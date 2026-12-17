<?php

declare(strict_types=1);

namespace App;

use App\Domain\Channel;
use App\Domain\MemberSnapshot;
use App\Domain\TriggerType;
use DateTimeImmutable;
use PDO;

final class ReminderEngine
{
    public function __construct(
        private readonly PDO $pdo,
        private readonly GymRepository $repository,
        private readonly NotificationDispatcher $dispatcher,
    ) {
    }

    public function runAutomated(DateTimeImmutable $now): array
    {
        $templates = $this->repository->templates();
        $snapshots = $this->repository->allSnapshots($now);

        $summary = [
            'evaluated_members' => count($snapshots),
            'dispatched' => 0,
            'skipped_already_sent' => 0,
            'skipped_disabled_or_missing' => 0,
            'by_trigger' => [
                TriggerType::Expiry7Days->value => 0,
                TriggerType::Expiry3Days->value => 0,
                TriggerType::ExpiryToday->value => 0,
                TriggerType::Inactive30Days->value => 0,
            ],
        ];

        foreach ($snapshots as $member) {
            $matches = $this->matchingTriggers($member);
            foreach ($matches as [$trigger, $anchorDate]) {
                $tpl = $templates[$trigger->value] ?? null;
                if ($tpl === null || (int) $tpl['is_enabled'] !== 1) {
                    $summary['skipped_disabled_or_missing']++;
                    continue;
                }

                $channel = $member->bestAvailableChannel();
                $result = $this->dispatchIdempotent(
                    member: $member,
                    trigger: $trigger,
                    anchorDate: $anchorDate,
                    channel: $channel,
                    subjectTemplate: (string) $tpl['subject'],
                    bodyTemplate: (string) $tpl['body_template'],
                    now: $now
                );

                if ($result === 'duplicate') {
                    $summary['skipped_already_sent']++;
                } elseif ($result === 'dispatched') {
                    $summary['dispatched']++;
                    $summary['by_trigger'][$trigger->value]++;
                } else {
                    $summary['skipped_disabled_or_missing']++;
                }
            }
        }

        return $summary;
    }

    public function sendManual(
        MemberSnapshot $member,
        TriggerType $trigger,
        Channel $channel,
        DateTimeImmutable $now
    ): bool {
        $templates = $this->repository->templates();
        $tpl = $templates[$trigger->value] ?? [
            'subject' => $trigger->defaultSubject(),
            'body_template' => $trigger->defaultBody(),
        ];

        $anchor = 'manual-' . $now->format('YmdHis');
        return $this->dispatchIdempotent(
            member: $member,
            trigger: $trigger,
            anchorDate: $anchor,
            channel: $channel,
            subjectTemplate: (string) $tpl['subject'],
            bodyTemplate: (string) $tpl['body_template'],
            now: $now
        ) === 'dispatched';
    }

    public function renderTemplate(string $template, MemberSnapshot $member): string
    {
        $expiryFormatted = (new DateTimeImmutable($member->expiresOn))->format('M j, Y');
        $replacements = [
            '{{Name}}' => $member->fullName,
            '{{GymName}}' => app_env('GYM_NAME', 'IronPulse Fitness Gym'),
            '{{PlanType}}' => $member->planType->label(),
            '{{ExpiryDate}}' => $expiryFormatted,
            '{{DaysLeft}}' => (string) max(0, $member->daysRemaining),
            '{{DaysSinceVisit}}' => (string) $member->daysSinceActivity,
            '{{MemberCode}}' => $member->memberCode,
        ];

        return strtr($template, $replacements);
    }

    private function matchingTriggers(MemberSnapshot $member): array
    {
        $triggers = [];

        if ($member->daysRemaining === 7) {
            $triggers[] = [TriggerType::Expiry7Days, $member->expiresOn];
        } elseif ($member->daysRemaining === 3) {
            $triggers[] = [TriggerType::Expiry3Days, $member->expiresOn];
        } elseif ($member->daysRemaining === 0) {
            $triggers[] = [TriggerType::ExpiryToday, $member->expiresOn];
        }

        if ($member->isInactive30Days && $member->daysRemaining !== 0) {
            $triggers[] = [TriggerType::Inactive30Days, $member->activityAnchorDate];
        }

        return $triggers;
    }

    private function dispatchIdempotent(
        MemberSnapshot $member,
        TriggerType $trigger,
        string $anchorDate,
        Channel $channel,
        string $subjectTemplate,
        string $bodyTemplate,
        DateTimeImmutable $now
    ): string {
        $check = $this->pdo->prepare(
            'SELECT id FROM notification_dispatches
             WHERE member_id = :member_id AND trigger_type = :trigger AND anchor_date = :anchor AND channel = :channel
             LIMIT 1'
        );
        $check->execute([
            ':member_id' => $member->id,
            ':trigger' => $trigger->value,
            ':anchor' => $anchorDate,
            ':channel' => $channel->value,
        ]);

        if ($check->fetchColumn() !== false) {
            return 'duplicate';
        }

        $recipient = $member->recipientFor($channel);
        if ($recipient === '') {
            return 'missing_recipient';
        }

        $renderedSubject = $this->renderTemplate($subjectTemplate, $member);
        $renderedBody = $this->renderTemplate($bodyTemplate, $member);
        $delivery = $this->dispatcher->send($channel, $recipient, $renderedSubject, $renderedBody);

        $isSqlite = Database::isSqlite($this->pdo);
        $sql = $isSqlite
            ? 'INSERT OR IGNORE INTO notification_dispatches
               (member_id, trigger_type, anchor_date, channel, recipient, rendered_message, delivery_status, provider_note, dispatched_at)
               VALUES (:member_id, :trigger, :anchor, :channel, :recipient, :message, :status, :note, :at)'
            : 'INSERT IGNORE INTO notification_dispatches
               (member_id, trigger_type, anchor_date, channel, recipient, rendered_message, delivery_status, provider_note, dispatched_at)
               VALUES (:member_id, :trigger, :anchor, :channel, :recipient, :message, :status, :note, :at)';

        $insert = $this->pdo->prepare($sql);
        $insert->execute([
            ':member_id' => $member->id,
            ':trigger' => $trigger->value,
            ':anchor' => $anchorDate,
            ':channel' => $channel->value,
            ':recipient' => $recipient,
            ':message' => $renderedBody,
            ':status' => $delivery['status'],
            ':note' => $delivery['note'],
            ':at' => $now->format('Y-m-d H:i:s'),
        ]);

        return $insert->rowCount() > 0 ? 'dispatched' : 'duplicate';
    }
}
