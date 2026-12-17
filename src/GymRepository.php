<?php

declare(strict_types=1);

namespace App;

use App\Domain\Channel;
use App\Domain\MemberSnapshot;
use App\Domain\MembershipState;
use App\Domain\PlanType;
use App\Domain\TriggerType;
use DateTimeImmutable;
use InvalidArgumentException;
use PDO;

final class GymRepository
{
    public function __construct(private readonly PDO $pdo)
    {
        $this->ensureDefaultTemplates();
    }

    public function ensureDefaultTemplates(): void
    {
        $now = (new DateTimeImmutable())->format('Y-m-d H:i:s');
        $isSqlite = Database::isSqlite($this->pdo);
        $sql = $isSqlite
            ? 'INSERT OR IGNORE INTO message_templates (trigger_type, label, subject, body_template, is_enabled, updated_at) VALUES (:type, :label, :subject, :body, 1, :updated)'
            : 'INSERT IGNORE INTO message_templates (trigger_type, label, subject, body_template, is_enabled, updated_at) VALUES (:type, :label, :subject, :body, 1, :updated)';
        $stmt = $this->pdo->prepare($sql);

        foreach (TriggerType::cases() as $trigger) {
            $stmt->execute([
                ':type' => $trigger->value,
                ':label' => $trigger->label(),
                ':subject' => $trigger->defaultSubject(),
                ':body' => $trigger->defaultBody(),
                ':updated' => $now,
            ]);
        }
    }

    public function allSnapshots(DateTimeImmutable $today): array
    {
        $sql = <<<'SQL'
            SELECT
                m.id,
                m.member_code,
                m.full_name,
                m.phone,
                m.email,
                m.messenger_psid,
                m.preferred_channel,
                m.joined_on,
                m.notes,
                latest.plan_type,
                latest.starts_on,
                latest.expires_on,
                latest.amount_php,
                COALESCE(cycles.cycle_count, 1) AS cycle_count,
                COALESCE(cycles.renewal_count, 0) AS renewal_count,
                att.last_checkin_at,
                COALESCE(att.total_checkins, 0) AS total_checkins
            FROM members m
            LEFT JOIN memberships latest ON latest.id = (
                SELECT ms.id
                FROM memberships ms
                WHERE ms.member_id = m.id
                ORDER BY ms.expires_on DESC, ms.id DESC
                LIMIT 1
            )
            LEFT JOIN (
                SELECT
                    member_id,
                    COUNT(*) AS cycle_count,
                    SUM(CASE WHEN is_renewal = 1 THEN 1 ELSE 0 END) AS renewal_count
                FROM memberships
                GROUP BY member_id
            ) cycles ON cycles.member_id = m.id
            LEFT JOIN (
                SELECT
                    member_id,
                    MAX(checked_in_at) AS last_checkin_at,
                    COUNT(*) AS total_checkins
                FROM attendance_logs
                GROUP BY member_id
            ) att ON att.member_id = m.id
            ORDER BY m.id DESC
        SQL;

        $rows = $this->pdo->query($sql)->fetchAll();
        return array_map(
            static fn (array $row): MemberSnapshot => MemberSnapshot::fromRow($row, $today),
            $rows
        );
    }

    public function findSnapshot(int $memberId, DateTimeImmutable $today): ?MemberSnapshot
    {
        foreach ($this->allSnapshots($today) as $snapshot) {
            if ($snapshot->id === $memberId) {
                return $snapshot;
            }
        }
        return null;
    }

    public function registerMember(
        string $fullName,
        string $phone,
        string $email,
        string $messengerPsid,
        Channel $preferredChannel,
        PlanType $planType,
        int $amountPhp,
        string $paymentMethod,
        string $referenceNo,
        DateTimeImmutable $startsOn,
        string $notes = '',
        ?DateTimeImmutable $paidAt = null
    ): int {
        $fullName = trim($fullName);
        if ($fullName === '') {
            throw new InvalidArgumentException("Enter the member's full name.");
        }

        $paidTimestamp = ($paidAt ?? new DateTimeImmutable())->format('Y-m-d H:i:s');
        $startDate = $startsOn->format('Y-m-d');
        $expiryDate = $planType->computeExpiry($startsOn)->format('Y-m-d');

        $this->pdo->beginTransaction();
        try {
            $nextNumber = ((int) $this->pdo->query('SELECT COALESCE(MAX(id), 0) FROM members')->fetchColumn()) + 1001;
            $memberCode = 'TG-' . $nextNumber;

            $insertMember = $this->pdo->prepare(
                'INSERT INTO members (member_code, full_name, phone, email, messenger_psid, preferred_channel, joined_on, notes, created_at)
                 VALUES (:code, :name, :phone, :email, :psid, :channel, :joined, :notes, :created)'
            );
            $insertMember->execute([
                ':code' => $memberCode,
                ':name' => mb_substr($fullName, 0, 180),
                ':phone' => mb_substr(trim($phone), 0, 40),
                ':email' => mb_substr(trim($email), 0, 190),
                ':psid' => mb_substr(trim($messengerPsid), 0, 120),
                ':channel' => $preferredChannel->value,
                ':joined' => $startDate,
                ':notes' => mb_substr(trim($notes), 0, 500),
                ':created' => $paidTimestamp,
            ]);

            $memberId = (int) $this->pdo->lastInsertId();

            $insertMembership = $this->pdo->prepare(
                'INSERT INTO memberships (member_id, plan_type, starts_on, expires_on, amount_php, payment_method, reference_no, is_renewal, paid_at)
                 VALUES (:member_id, :plan, :starts, :expires, :amount, :method, :ref, 0, :paid_at)'
            );
            $insertMembership->execute([
                ':member_id' => $memberId,
                ':plan' => $planType->value,
                ':starts' => $startDate,
                ':expires' => $expiryDate,
                ':amount' => max(0, $amountPhp),
                ':method' => trim($paymentMethod) !== '' ? trim($paymentMethod) : 'Cash',
                ':ref' => mb_substr(trim($referenceNo), 0, 80),
                ':paid_at' => $paidTimestamp,
            ]);

            $this->pdo->commit();
            return $memberId;
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    public function renewMembership(
        int $memberId,
        PlanType $planType,
        int $amountPhp,
        string $paymentMethod,
        string $referenceNo,
        DateTimeImmutable $today,
        ?DateTimeImmutable $paidAt = null
    ): string {
        $snapshot = $this->findSnapshot($memberId, $today);
        if ($snapshot === null) {
            throw new InvalidArgumentException('Member not found.');
        }

        $todayMidnight = $today->setTime(0, 0, 0);
        $currentExpiry = (new DateTimeImmutable($snapshot->expiresOn))->setTime(0, 0, 0);
        $effectiveStart = $currentExpiry > $todayMidnight ? $currentExpiry : $todayMidnight;
        $newExpiry = $planType->computeExpiry($effectiveStart);

        $stmt = $this->pdo->prepare(
            'INSERT INTO memberships (member_id, plan_type, starts_on, expires_on, amount_php, payment_method, reference_no, is_renewal, paid_at)
             VALUES (:member_id, :plan, :starts, :expires, :amount, :method, :ref, 1, :paid_at)'
        );
        $stmt->execute([
            ':member_id' => $memberId,
            ':plan' => $planType->value,
            ':starts' => $effectiveStart->format('Y-m-d'),
            ':expires' => $newExpiry->format('Y-m-d'),
            ':amount' => max(0, $amountPhp),
            ':method' => trim($paymentMethod) !== '' ? trim($paymentMethod) : 'Cash',
            ':ref' => mb_substr(trim($referenceNo), 0, 80),
            ':paid_at' => ($paidAt ?? $today)->format('Y-m-d H:i:s'),
        ]);

        return $newExpiry->format('Y-m-d');
    }

    public function recordCheckin(string $query, DateTimeImmutable $now, string $source = 'desk'): array
    {
        $needle = trim($query);
        if ($needle === '') {
            throw new InvalidArgumentException('Enter a member code or name to check in.');
        }

        $stmt = $this->pdo->prepare(
            'SELECT id FROM members
             WHERE UPPER(member_code) = UPPER(:exact_code)
                OR CAST(id AS CHAR) = :exact_id
                OR LOWER(full_name) LIKE LOWER(:partial_name)
             ORDER BY CASE WHEN UPPER(member_code) = UPPER(:order_code) THEN 0 ELSE 1 END, id ASC
             LIMIT 1'
        );
        $stmt->execute([
            ':exact_code' => $needle,
            ':exact_id' => $needle,
            ':partial_name' => '%' . $needle . '%',
            ':order_code' => $needle,
        ]);
        $memberId = $stmt->fetchColumn();
        if ($memberId === false) {
            throw new InvalidArgumentException("No member found for \"{$needle}\". Check the spelling or add them as a new member.");
        }
        $memberId = (int) $memberId;

        $recentStmt = $this->pdo->prepare(
            'SELECT checked_in_at FROM attendance_logs WHERE member_id = :id ORDER BY checked_in_at DESC LIMIT 1'
        );
        $recentStmt->execute([':id' => $memberId]);
        $lastRaw = $recentStmt->fetchColumn();
        if (is_string($lastRaw) && $lastRaw !== '') {
            $lastDt = new DateTimeImmutable($lastRaw);
            $secondsDiff = abs($now->getTimestamp() - $lastDt->getTimestamp());
            if ($secondsDiff < 600) {
                $snapshot = $this->findSnapshot($memberId, $now);
                return [
                    'duplicate' => true,
                    'member' => $snapshot,
                ];
            }
        }

        $insert = $this->pdo->prepare(
            'INSERT INTO attendance_logs (member_id, checked_in_at, checkin_date, checkin_hour, source)
             VALUES (:member_id, :checked_in_at, :checkin_date, :checkin_hour, :source)'
        );
        $insert->execute([
            ':member_id' => $memberId,
            ':checked_in_at' => $now->format('Y-m-d H:i:s'),
            ':checkin_date' => $now->format('Y-m-d'),
            ':checkin_hour' => (int) $now->format('G'),
            ':source' => $source,
        ]);

        return [
            'duplicate' => false,
            'member' => $this->findSnapshot($memberId, $now),
        ];
    }

    public function memberDetail(int $memberId, DateTimeImmutable $today): ?array
    {
        $snapshot = $this->findSnapshot($memberId, $today);
        if ($snapshot === null) {
            return null;
        }

        $mStmt = $this->pdo->prepare(
            'SELECT id, plan_type, starts_on, expires_on, amount_php, payment_method, reference_no, is_renewal, paid_at
             FROM memberships WHERE member_id = :id ORDER BY id DESC'
        );
        $mStmt->execute([':id' => $memberId]);

        $aStmt = $this->pdo->prepare(
            'SELECT checked_in_at, source FROM attendance_logs WHERE member_id = :id ORDER BY checked_in_at DESC LIMIT 20'
        );
        $aStmt->execute([':id' => $memberId]);

        $nStmt = $this->pdo->prepare(
            'SELECT trigger_type, channel, recipient, rendered_message, delivery_status, dispatched_at
             FROM notification_dispatches WHERE member_id = :id ORDER BY dispatched_at DESC LIMIT 15'
        );
        $nStmt->execute([':id' => $memberId]);

        return [
            'snapshot' => $snapshot,
            'memberships' => $mStmt->fetchAll(),
            'attendance' => $aStmt->fetchAll(),
            'notifications' => $nStmt->fetchAll(),
        ];
    }

    public function templates(): array
    {
        $rows = $this->pdo->query(
            'SELECT trigger_type, label, subject, body_template, is_enabled, updated_at FROM message_templates'
        )->fetchAll();

        $ordered = [];
        foreach (TriggerType::cases() as $case) {
            foreach ($rows as $row) {
                if ($row['trigger_type'] === $case->value) {
                    $ordered[$case->value] = $row;
                }
            }
        }
        return $ordered;
    }

    public function updateTemplate(TriggerType $trigger, string $subject, string $bodyTemplate, bool $isEnabled): void
    {
        $stmt = $this->pdo->prepare(
            'UPDATE message_templates
             SET subject = :subject, body_template = :body, is_enabled = :enabled, updated_at = :updated
             WHERE trigger_type = :type'
        );
        $stmt->execute([
            ':subject' => mb_substr(trim($subject), 0, 190),
            ':body' => trim($bodyTemplate),
            ':enabled' => $isEnabled ? 1 : 0,
            ':updated' => (new DateTimeImmutable())->format('Y-m-d H:i:s'),
            ':type' => $trigger->value,
        ]);
    }

    public function recentDispatches(int $limit = 30): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT d.*, m.full_name, m.member_code
             FROM notification_dispatches d
             INNER JOIN members m ON m.id = d.member_id
             ORDER BY d.dispatched_at DESC, d.id DESC
             LIMIT :lim'
        );
        $stmt->bindValue(':lim', $limit, PDO::PARAM_INT);
        $stmt->execute();
        return $stmt->fetchAll();
    }

    public function recentPayments(int $limit = 20): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT ms.*, m.full_name, m.member_code
             FROM memberships ms
             INNER JOIN members m ON m.id = ms.member_id
             ORDER BY ms.paid_at DESC, ms.id DESC
             LIMIT :lim'
        );
        $stmt->bindValue(':lim', $limit, PDO::PARAM_INT);
        $stmt->execute();
        return $stmt->fetchAll();
    }

    public function todayCheckins(DateTimeImmutable $today, int $limit = 20): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT a.checked_in_at, a.source, m.id AS member_id, m.full_name, m.member_code
             FROM attendance_logs a
             INNER JOIN members m ON m.id = a.member_id
             WHERE a.checkin_date = :today
             ORDER BY a.checked_in_at DESC, a.id DESC
             LIMIT :lim'
        );
        $stmt->bindValue(':today', $today->format('Y-m-d'));
        $stmt->bindValue(':lim', $limit, PDO::PARAM_INT);
        $stmt->execute();
        return $stmt->fetchAll();
    }

    public function dashboardMetrics(DateTimeImmutable $today): array
    {
        $snapshots = $this->allSnapshots($today);
        $todayStr = $today->format('Y-m-d');
        $monthPrefix = $today->format('Y-m');
        $weekStartStr = $today->modify('-6 days')->format('Y-m-d 00:00:00');
        $monthStartStr = $today->format('Y-m-01 00:00:00');
        $todayStartStr = $todayStr . ' 00:00:00';
        $todayEndStr = $todayStr . ' 23:59:59';

        $counts = [
            'total' => count($snapshots),
            'active_valid' => 0,
            'active_monthly' => 0,
            'active_annual' => 0,
            'expiring_window' => 0,
            'expiring_monthly' => 0,
            'expiring_annual' => 0,
            'expires_today' => 0,
            'expired_unrenewed' => 0,
            'inactive_30d' => 0,
            'new_this_month' => 0,
            'returning_members' => 0,
            'first_time_members' => 0,
        ];

        $dueForRenewal = [];
        $expiredUnrenewed = [];
        $inactiveMembers = [];

        foreach ($snapshots as $member) {
            if ($member->state->isCurrentlyValid()) {
                $counts['active_valid']++;
                if ($member->planType === PlanType::Monthly) {
                    $counts['active_monthly']++;
                } else {
                    $counts['active_annual']++;
                }
            }

            if ($member->state === MembershipState::ExpiringSoon || $member->state === MembershipState::ExpiresToday) {
                $counts['expiring_window']++;
                if ($member->planType === PlanType::Monthly) {
                    $counts['expiring_monthly']++;
                } else {
                    $counts['expiring_annual']++;
                }
                $dueForRenewal[] = $member;
            }

            if ($member->state === MembershipState::ExpiresToday) {
                $counts['expires_today']++;
            }

            if ($member->state === MembershipState::Expired) {
                $counts['expired_unrenewed']++;
                $expiredUnrenewed[] = $member;
                $dueForRenewal[] = $member;
            }

            if ($member->isInactive30Days) {
                $counts['inactive_30d']++;
                $inactiveMembers[] = $member;
            }

            if (str_starts_with($member->joinedOn, $monthPrefix)) {
                $counts['new_this_month']++;
            }

            if ($member->isReturning) {
                $counts['returning_members']++;
            } else {
                $counts['first_time_members']++;
            }
        }

        usort(
            $dueForRenewal,
            static fn (MemberSnapshot $a, MemberSnapshot $b): int => $a->daysRemaining <=> $b->daysRemaining
        );
        usort(
            $inactiveMembers,
            static fn (MemberSnapshot $a, MemberSnapshot $b): int => $b->daysSinceActivity <=> $a->daysSinceActivity
        );

        $salesStmt = $this->pdo->prepare(
            'SELECT
                COALESCE(SUM(CASE WHEN paid_at BETWEEN :today_start AND :today_end THEN amount_php ELSE 0 END), 0) AS daily_sales,
                COALESCE(SUM(CASE WHEN paid_at BETWEEN :week_start AND :week_end THEN amount_php ELSE 0 END), 0) AS weekly_sales,
                COALESCE(SUM(CASE WHEN paid_at BETWEEN :month_start AND :month_end THEN amount_php ELSE 0 END), 0) AS monthly_sales,
                COALESCE(SUM(CASE WHEN paid_at BETWEEN :m2_start AND :m2_end AND is_renewal = 0 THEN 1 ELSE 0 END), 0) AS monthly_new_tx,
                COALESCE(SUM(CASE WHEN paid_at BETWEEN :m3_start AND :m3_end AND is_renewal = 1 THEN 1 ELSE 0 END), 0) AS monthly_renewal_tx
             FROM memberships'
        );
        $salesStmt->execute([
            ':today_start' => $todayStartStr,
            ':today_end' => $todayEndStr,
            ':week_start' => $weekStartStr,
            ':week_end' => $todayEndStr,
            ':month_start' => $monthStartStr,
            ':month_end' => $todayEndStr,
            ':m2_start' => $monthStartStr,
            ':m2_end' => $todayEndStr,
            ':m3_start' => $monthStartStr,
            ':m3_end' => $todayEndStr,
        ]);
        $sales = $salesStmt->fetch() ?: [];

        $hourlyBuckets = [];
        for ($h = 5; $h <= 21; $h++) {
            $hourlyBuckets[$h] = 0;
        }
        $hStmt = $this->pdo->prepare(
            'SELECT checkin_hour, COUNT(*) AS visits
             FROM attendance_logs
             WHERE checkin_date = :today
             GROUP BY checkin_hour'
        );
        $hStmt->execute([':today' => $todayStr]);
        $todayVisitsTotal = 0;
        foreach ($hStmt->fetchAll() as $row) {
            $hour = (int) $row['checkin_hour'];
            $visits = (int) $row['visits'];
            $todayVisitsTotal += $visits;
            if (isset($hourlyBuckets[$hour])) {
                $hourlyBuckets[$hour] = $visits;
            }
        }

        $dailyTrend = [];
        for ($i = 6; $i >= 0; $i--) {
            $d = $today->modify("-{$i} days");
            $dailyTrend[$d->format('Y-m-d')] = [
                'date' => $d->format('Y-m-d'),
                'label' => $d->format('D'),
                'visits' => 0,
            ];
        }
        $dStmt = $this->pdo->prepare(
            'SELECT checkin_date, COUNT(*) AS visits
             FROM attendance_logs
             WHERE checkin_date BETWEEN :start_date AND :end_date
             GROUP BY checkin_date'
        );
        $dStmt->execute([
            ':start_date' => $today->modify('-6 days')->format('Y-m-d'),
            ':end_date' => $todayStr,
        ]);
        foreach ($dStmt->fetchAll() as $row) {
            $dateKey = (string) $row['checkin_date'];
            if (isset($dailyTrend[$dateKey])) {
                $dailyTrend[$dateKey]['visits'] = (int) $row['visits'];
            }
        }

        return [
            'counts' => $counts,
            'sales' => [
                'daily' => (int) ($sales['daily_sales'] ?? 0),
                'weekly' => (int) ($sales['weekly_sales'] ?? 0),
                'monthly' => (int) ($sales['monthly_sales'] ?? 0),
                'monthly_new_tx' => (int) ($sales['monthly_new_tx'] ?? 0),
                'monthly_renewal_tx' => (int) ($sales['monthly_renewal_tx'] ?? 0),
            ],
            'attendance' => [
                'today_total' => $todayVisitsTotal,
                'hourly' => $hourlyBuckets,
                'daily_trend' => array_values($dailyTrend),
            ],
            'queues' => [
                'due_for_renewal' => $dueForRenewal,
                'expired_unrenewed' => $expiredUnrenewed,
                'inactive_30d' => $inactiveMembers,
            ],
            'snapshots' => $snapshots,
        ];
    }
}
