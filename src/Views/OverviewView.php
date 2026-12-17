<?php

declare(strict_types=1);

namespace App\Views;

use App\Domain\TriggerType;
use DateTimeImmutable;

final class OverviewView
{
    private const QUEUE_LIMIT = 7;
    private const ARRIVALS_LIMIT = 8;

    public static function render(array $ctx): void
    {
        $metrics = $ctx['metrics'];
        $csrf = (string) $ctx['csrf'];
        $counts = $metrics['counts'];
        $sales = $metrics['sales'];
        $attendance = $metrics['attendance'];
        $queues = $metrics['queues'];
        $arrivals = $ctx['todayCheckins'] ?? [];
        $due = $queues['due_for_renewal'];
        $absent = $queues['inactive_30d'];
        ?>
        <div class="ov-top">
            <section class="card ov-action" aria-labelledby="ov-renew-title">
                <div class="ov-group">
                    <div class="ov-group-head">
                        <h2 class="section-title" id="ov-renew-title">Needs renewal</h2>
                        <span class="ov-count tabular"><?= number_format(count($due)) ?></span>
                        <?php if (count($due) > self::QUEUE_LIMIT): ?>
                            <a class="ov-more" href="index.php?tab=members&amp;filter=due">See all</a>
                        <?php endif; ?>
                    </div>
                    <?php if ($due === []): ?>
                        <div class="empty-state">No one needs renewal</div>
                    <?php else: ?>
                        <div class="queue-list">
                            <?php foreach (array_slice($due, 0, self::QUEUE_LIMIT) as $m): ?>
                                <?php
                                $trigger = match (true) {
                                    $m->daysRemaining >= 5 => TriggerType::Expiry7Days,
                                    $m->daysRemaining >= 1 => TriggerType::Expiry3Days,
                                    default => TriggerType::ExpiryToday,
                                };
                                $channel = $m->bestAvailableChannel();
                                ?>
                                <div class="queue-row">
                                    <div class="member-cell">
                                        <div class="avatar" aria-hidden="true"><?= Format::e($m->initials()) ?></div>
                                        <div class="member-info">
                                            <div class="member-name">
                                                <a href="index.php?tab=overview&amp;inspect=<?= $m->id ?>"><?= Format::e($m->fullName) ?></a>
                                            </div>
                                            <div class="member-sub tabular">
                                                <span class="badge badge-<?= Format::e($m->state->badgeTone()) ?>"><?= Format::e(Format::daysBadgeText($m->daysRemaining)) ?></span>
                                                <span><?= Format::e($m->planType->label()) ?>, ends <?= Format::e(Format::dateShort($m->expiresOn)) ?></span>
                                                <span class="ov-code"><?= Format::e($m->memberCode) ?></span>
                                            </div>
                                        </div>
                                    </div>
                                    <div class="row-actions">
                                        <form method="post" action="index.php?tab=overview" class="ov-inline">
                                            <input type="hidden" name="csrf_token" value="<?= Format::e($csrf) ?>">
                                            <input type="hidden" name="action" value="send_manual_reminder">
                                            <input type="hidden" name="member_id" value="<?= $m->id ?>">
                                            <input type="hidden" name="trigger_type" value="<?= Format::e($trigger->value) ?>">
                                            <input type="hidden" name="channel" value="<?= Format::e($channel->value) ?>">
                                            <button type="submit" class="btn btn-ghost btn-sm">Remind by <?= Format::e($channel->label()) ?></button>
                                        </form>
                                        <button
                                            type="button"
                                            class="btn btn-primary btn-sm"
                                            data-renew-member="<?= $m->id ?>"
                                            data-member-name="<?= Format::e($m->fullName) ?>"
                                            data-member-plan="<?= Format::e($m->planType->value) ?>"
                                        >Renew</button>
                                    </div>
                                </div>
                            <?php endforeach; ?>
                        </div>
                    <?php endif; ?>
                </div>

                <div class="ov-group">
                    <div class="ov-group-head">
                        <h2 class="section-title">Away 30+ days</h2>
                        <span class="ov-count tabular"><?= number_format(count($absent)) ?></span>
                        <?php if (count($absent) > self::QUEUE_LIMIT): ?>
                            <a class="ov-more" href="index.php?tab=members&amp;filter=inactive">See all</a>
                        <?php endif; ?>
                    </div>
                    <?php if ($absent === []): ?>
                        <div class="empty-state">No one is away 30+ days</div>
                    <?php else: ?>
                        <div class="queue-list">
                            <?php foreach (array_slice($absent, 0, self::QUEUE_LIMIT) as $m): ?>
                                <?php $channel = $m->bestAvailableChannel(); ?>
                                <div class="queue-row">
                                    <div class="member-cell">
                                        <div class="avatar" aria-hidden="true"><?= Format::e($m->initials()) ?></div>
                                        <div class="member-info">
                                            <div class="member-name">
                                                <a href="index.php?tab=overview&amp;inspect=<?= $m->id ?>"><?= Format::e($m->fullName) ?></a>
                                            </div>
                                            <div class="member-sub tabular">
                                                <span class="badge badge-orange"><?= (int) $m->daysSinceActivity ?> days away</span>
                                                <span>Last visit <?= Format::e(Format::dateShort($m->activityAnchorDate)) ?></span>
                                                <span><?= Format::e($m->state->label()) ?></span>
                                            </div>
                                        </div>
                                    </div>
                                    <div class="row-actions">
                                        <form method="post" action="index.php?tab=overview" class="ov-inline">
                                            <input type="hidden" name="csrf_token" value="<?= Format::e($csrf) ?>">
                                            <input type="hidden" name="action" value="send_manual_reminder">
                                            <input type="hidden" name="member_id" value="<?= $m->id ?>">
                                            <input type="hidden" name="trigger_type" value="<?= Format::e(TriggerType::Inactive30Days->value) ?>">
                                            <input type="hidden" name="channel" value="<?= Format::e($channel->value) ?>">
                                            <button type="submit" class="btn btn-secondary btn-sm">Invite back by <?= Format::e($channel->label()) ?></button>
                                        </form>
                                    </div>
                                </div>
                            <?php endforeach; ?>
                        </div>
                    <?php endif; ?>
                </div>
            </section>

            <section class="card ov-arrivals" aria-labelledby="ov-arrivals-title">
                <div class="ov-group-head">
                    <h2 class="section-title" id="ov-arrivals-title">Checked in today</h2>
                    <span class="ov-count tabular"><?= number_format((int) $attendance['today_total']) ?></span>
                    <a class="ov-more" href="index.php?tab=attendance">Attendance</a>
                </div>
                <?php if ($arrivals === []): ?>
                    <div class="empty-state">No one yet. Type a name in the check-in bar.</div>
                <?php else: ?>
                    <ol class="ov-arrival-list">
                        <?php foreach (array_slice($arrivals, 0, self::ARRIVALS_LIMIT) as $log): ?>
                            <li class="ov-arrival">
                                <time class="ov-time tabular" datetime="<?= Format::e((string) $log['checked_in_at']) ?>"><?= Format::e((new DateTimeImmutable((string) $log['checked_in_at']))->format('g:i A')) ?></time>
                                <a class="ov-arrival-name" href="index.php?tab=overview&amp;inspect=<?= (int) $log['member_id'] ?>"><?= Format::e((string) $log['full_name']) ?></a>
                                <span class="ov-code tabular"><?= Format::e((string) $log['member_code']) ?></span>
                            </li>
                        <?php endforeach; ?>
                    </ol>
                <?php endif; ?>
            </section>
        </div>

        <section class="ov-numbers" aria-label="Memberships and sales">
            <div class="ov-strip">
                <a class="ov-stat" href="index.php?tab=members&amp;filter=active">
                    <span class="ov-stat-label">Active</span>
                    <span class="ov-stat-value tabular"><?= number_format((int) $counts['active_valid']) ?></span>
                    <span class="ov-stat-sub tabular"><?= number_format((int) $counts['active_monthly']) ?> monthly, <?= number_format((int) $counts['active_annual']) ?> annual</span>
                </a>
                <a class="ov-stat" href="index.php?tab=members&amp;filter=expiring">
                    <span class="ov-stat-label"><span class="ov-dot ov-dot-warn" aria-hidden="true"></span>Expiring soon</span>
                    <span class="ov-stat-value tabular"><?= number_format((int) $counts['expiring_window']) ?></span>
                    <span class="ov-stat-sub tabular"><?= number_format((int) $counts['expiring_monthly']) ?> monthly, <?= number_format((int) $counts['expiring_annual']) ?> annual<?php if ((int) $counts['expires_today'] > 0): ?>, <?= number_format((int) $counts['expires_today']) ?> today<?php endif; ?></span>
                </a>
                <a class="ov-stat" href="index.php?tab=members&amp;filter=expired">
                    <span class="ov-stat-label"><span class="ov-dot ov-dot-danger" aria-hidden="true"></span>Expired, not renewed</span>
                    <span class="ov-stat-value tabular"><?= number_format((int) $counts['expired_unrenewed']) ?></span>
                    <span class="ov-stat-sub"></span>
                </a>
                <a class="ov-stat" href="index.php?tab=members&amp;filter=inactive">
                    <span class="ov-stat-label"><span class="ov-dot ov-dot-urgent" aria-hidden="true"></span>Away 30+ days</span>
                    <span class="ov-stat-value tabular"><?= number_format((int) $counts['inactive_30d']) ?></span>
                    <span class="ov-stat-sub">No visit in a month</span>
                </a>
            </div>
            <div class="ov-strip">
                <div class="ov-stat">
                    <span class="ov-stat-label">Sales today</span>
                    <span class="ov-stat-value tabular"><?= Format::peso((int) $sales['daily']) ?></span>
                    <span class="ov-stat-sub">New members and renewals</span>
                </div>
                <div class="ov-stat">
                    <span class="ov-stat-label">Last 7 days</span>
                    <span class="ov-stat-value tabular"><?= Format::peso((int) $sales['weekly']) ?></span>
                    <span class="ov-stat-sub"></span>
                </div>
                <div class="ov-stat">
                    <span class="ov-stat-label">This month</span>
                    <span class="ov-stat-value tabular"><?= Format::peso((int) $sales['monthly']) ?></span>
                    <span class="ov-stat-sub tabular"><?= number_format((int) $sales['monthly_new_tx']) ?> new, <?= Format::e(Format::plural((int) $sales['monthly_renewal_tx'], 'renewal')) ?></span>
                </div>
                <div class="ov-stat">
                    <span class="ov-stat-label">Joined this month</span>
                    <span class="ov-stat-value tabular"><?= number_format((int) $counts['new_this_month']) ?></span>
                    <span class="ov-stat-sub tabular"><?= number_format((int) $counts['first_time_members']) ?> first-time and <?= number_format((int) $counts['returning_members']) ?> returning in total</span>
                </div>
            </div>
        </section>

        <section class="ov-charts" aria-label="Attendance">
            <div class="card">
                <div class="section-head">
                    <div>
                        <h2 class="section-title">Check-ins by hour</h2>
                        <p class="section-desc"><?= Format::plural((int) $attendance['today_total'], 'check-in') ?> between 5 AM and 9 PM</p>
                    </div>
                </div>
                <?php Charts::hourly($attendance['hourly']); ?>
            </div>
            <div class="card">
                <div class="section-head">
                    <div>
                        <h2 class="section-title">Last 7 days</h2>
                        <p class="section-desc">Check-ins per day</p>
                    </div>
                </div>
                <?php Charts::daily($attendance['daily_trend']); ?>
            </div>
        </section>
        <?php
    }
}
