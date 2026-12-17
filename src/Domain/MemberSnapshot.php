<?php

declare(strict_types=1);

namespace App\Domain;

use DateTimeImmutable;

final readonly class MemberSnapshot
{
    public function __construct(
        public int $id,
        public string $memberCode,
        public string $fullName,
        public string $phone,
        public string $email,
        public string $messengerPsid,
        public Channel $preferredChannel,
        public string $joinedOn,
        public string $notes,
        public PlanType $planType,
        public string $startsOn,
        public string $expiresOn,
        public int $lastAmountPhp,
        public int $cycleCount,
        public int $renewalCount,
        public ?string $lastCheckinAt,
        public int $totalCheckins,
        public int $daysRemaining,
        public MembershipState $state,
        public int $daysSinceActivity,
        public bool $isInactive30Days,
        public bool $isReturning,
        public string $activityAnchorDate,
    ) {
    }

    public static function fromRow(array $row, DateTimeImmutable $today): self
    {
        $todayMidnight = $today->setTime(0, 0, 0);
        $expiresOnStr = (string) ($row['expires_on'] ?? $todayMidnight->format('Y-m-d'));
        $startsOnStr = (string) ($row['starts_on'] ?? $todayMidnight->format('Y-m-d'));
        $joinedOnStr = (string) ($row['joined_on'] ?? $startsOnStr);

        $expiresDate = (new DateTimeImmutable($expiresOnStr))->setTime(0, 0, 0);
        $diff = $todayMidnight->diff($expiresDate);
        $daysRemaining = (int) $diff->format('%r%a');
        $state = MembershipState::fromDaysRemaining($daysRemaining);

        $lastCheckinRaw = isset($row['last_checkin_at']) && $row['last_checkin_at'] !== null && $row['last_checkin_at'] !== ''
            ? (string) $row['last_checkin_at']
            : null;

        $anchorStr = $lastCheckinRaw !== null
            ? substr($lastCheckinRaw, 0, 10)
            : $joinedOnStr;
        $anchorDate = (new DateTimeImmutable($anchorStr))->setTime(0, 0, 0);
        $daysSinceActivity = max(0, (int) $anchorDate->diff($todayMidnight)->format('%r%a'));

        $cycleCount = max(1, (int) ($row['cycle_count'] ?? 1));
        $renewalCount = max(0, (int) ($row['renewal_count'] ?? 0));
        $isReturning = $cycleCount > 1 || $renewalCount > 0;

        $planType = PlanType::tryFrom((string) ($row['plan_type'] ?? 'monthly')) ?? PlanType::Monthly;
        $preferred = Channel::tryFrom((string) ($row['preferred_channel'] ?? 'sms')) ?? Channel::Sms;

        return new self(
            id: (int) $row['id'],
            memberCode: (string) $row['member_code'],
            fullName: (string) $row['full_name'],
            phone: (string) ($row['phone'] ?? ''),
            email: (string) ($row['email'] ?? ''),
            messengerPsid: (string) ($row['messenger_psid'] ?? ''),
            preferredChannel: $preferred,
            joinedOn: $joinedOnStr,
            notes: (string) ($row['notes'] ?? ''),
            planType: $planType,
            startsOn: $startsOnStr,
            expiresOn: $expiresOnStr,
            lastAmountPhp: (int) ($row['amount_php'] ?? 0),
            cycleCount: $cycleCount,
            renewalCount: $renewalCount,
            lastCheckinAt: $lastCheckinRaw,
            totalCheckins: (int) ($row['total_checkins'] ?? 0),
            daysRemaining: $daysRemaining,
            state: $state,
            daysSinceActivity: $daysSinceActivity,
            isInactive30Days: $daysSinceActivity >= 30,
            isReturning: $isReturning,
            activityAnchorDate: $anchorStr,
        );
    }

    public function initials(): string
    {
        $parts = preg_split('/\s+/u', trim($this->fullName)) ?: [];
        $filtered = array_values(array_filter(
            $parts,
            static fn (string $w): bool => $w !== '' && !in_array(rtrim($w, '.'), ['Jr', 'Sr', 'II', 'III', 'IV'], true)
        ));
        if ($filtered === []) {
            return 'GM';
        }
        $first = mb_strtoupper(mb_substr($filtered[0], 0, 1));
        if (count($filtered) === 1) {
            return $first;
        }
        $last = mb_strtoupper(mb_substr($filtered[count($filtered) - 1], 0, 1));
        return $first . $last;
    }

    public function recipientFor(Channel $channel): string
    {
        return match ($channel) {
            Channel::Sms => $this->phone,
            Channel::Email => $this->email,
            Channel::Messenger => $this->messengerPsid,
        };
    }

    public function bestAvailableChannel(): Channel
    {
        if ($this->recipientFor($this->preferredChannel) !== '') {
            return $this->preferredChannel;
        }
        foreach ([Channel::Sms, Channel::Email, Channel::Messenger] as $candidate) {
            if ($this->recipientFor($candidate) !== '') {
                return $candidate;
            }
        }
        return $this->preferredChannel;
    }
}
