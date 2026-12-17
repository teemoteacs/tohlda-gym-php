<?php

declare(strict_types=1);

namespace App\Views;

use App\Domain\Channel;
use App\Domain\MemberSnapshot;
use App\Domain\MembershipState;
use App\Domain\PlanType;
use App\Domain\TriggerType;
use DateTimeImmutable;

final class DashboardView
{
    public static function render(array $ctx): string
    {
        $gymName = (string) $ctx['gymName'];
        $now = $ctx['now'];
        $tab = (string) $ctx['tab'];
        $csrf = (string) $ctx['csrf'];
        $metrics = $ctx['metrics'];
        $counts = $metrics['counts'];
        $sales = $metrics['sales'];
        $attendance = $metrics['attendance'];
        $queues = $metrics['queues'];
        $flash = $ctx['flash'];
        $inspected = $ctx['inspected'];

        $monthlyDefault = PlanType::Monthly->defaultPricePhp();
        $annualDefault = PlanType::Annual->defaultPricePhp();

        ob_start();
        ?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
    <meta name="theme-color" media="(prefers-color-scheme: light)" content="#ffffff">
    <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0f172a">
    <title><?= Format::e($gymName) ?> · Gym Management</title>
    <link rel="stylesheet" href="assets/app.css">
</head>
<body>
<header class="app-header">
    <div class="header-inner">
        <div class="brand-group">
            <div class="brand-mark">TG</div>
            <div class="member-info">
                <h1 class="brand-title"><?= Format::e($gymName) ?></h1>
                <p class="brand-subtitle tabular"><?= Format::e($now->format('l, M j, Y · g:i A')) ?></p>
            </div>
        </div>

        <div class="header-actions">
            <form method="post" action="index.php?tab=<?= Format::e($tab) ?>" class="checkin-bar">
                <input type="hidden" name="csrf_token" value="<?= Format::e($csrf) ?>">
                <input type="hidden" name="action" value="checkin">
                <div class="checkin-input-wrap">
                    <input
                        id="quick-checkin-input"
                        type="text"
                        name="query"
                        placeholder="Check in code or name"
                        autocomplete="off"
                        autocorrect="off"
                        enterkeyhint="done"
                        required
                    >
                    <span class="kbd-hint">/</span>
                </div>
                <button type="submit" class="btn btn-brand">Check in</button>
            </form>

            <button type="button" class="btn btn-primary" data-open-modal="modal-register">+ New member</button>
        </div>
    </div>

    <nav class="nav-strip" aria-label="Primary sections">
        <a href="index.php?tab=overview" class="tab-link <?= $tab === 'overview' ? 'is-active' : '' ?>">
            Overview
        </a>
        <a href="index.php?tab=members" class="tab-link <?= $tab === 'members' ? 'is-active' : '' ?>">
            Members &amp; Payments
            <span class="tab-count"><?= number_format((int) $counts['total']) ?></span>
        </a>
        <a href="index.php?tab=attendance" class="tab-link <?= $tab === 'attendance' ? 'is-active' : '' ?>">
            Attendance &amp; Traffic
            <span class="tab-count"><?= number_format((int) $attendance['today_total']) ?></span>
        </a>
        <a href="index.php?tab=reminders" class="tab-link <?= $tab === 'reminders' ? 'is-active' : '' ?>">
            Automated Reminders
            <?php $attentionTotal = (int) $counts['expiring_window'] + (int) $counts['expired_unrenewed'] + (int) $counts['inactive_30d']; ?>
            <span class="tab-count <?= $attentionTotal > 0 ? 'is-alert' : '' ?>"><?= number_format($attentionTotal) ?></span>
        </a>
    </nav>
</header>

<main class="shell">
    <?php if ($tab === 'overview'): ?>
        <?php self::renderOverview($metrics, $ctx['todayCheckins'], $csrf); ?>
    <?php elseif ($tab === 'members'): ?>
        <?php self::renderMembers($ctx, $csrf); ?>
    <?php elseif ($tab === 'attendance'): ?>
        <?php self::renderAttendance($metrics, $ctx['todayCheckins'], $csrf); ?>
    <?php elseif ($tab === 'reminders'): ?>
        <?php self::renderReminders($ctx, $csrf); ?>
    <?php endif; ?>
</main>

<dialog id="modal-register" class="modal">
    <form method="post" action="index.php?tab=<?= Format::e($tab) ?>">
        <input type="hidden" name="csrf_token" value="<?= Format::e($csrf) ?>">
        <input type="hidden" name="action" value="register_member">
        <div class="modal-head">
            <h2 class="modal-title">Register new member</h2>
            <button type="button" class="btn btn-ghost btn-sm" data-close-modal>Close</button>
        </div>
        <div class="modal-body">
            <div class="form-grid">
                <div class="field is-full">
                    <label for="reg-name">Full name</label>
                    <input id="reg-name" type="text" name="full_name" maxlength="180" placeholder="Juan Dela Cruz" required>
                </div>
                <div class="field">
                    <label for="reg-phone">Mobile number (SMS)</label>
                    <input id="reg-phone" type="tel" name="phone" maxlength="40" placeholder="09171234567">
                </div>
                <div class="field">
                    <label for="reg-email">Email address</label>
                    <input id="reg-email" type="email" name="email" maxlength="190" placeholder="juan@example.ph">
                </div>
                <div class="field">
                    <label for="reg-psid">Messenger ID (optional)</label>
                    <input id="reg-psid" type="text" name="messenger_psid" maxlength="120" placeholder="PSID or opt-in token">
                </div>
                <div class="field">
                    <label for="reg-channel">Preferred reminder channel</label>
                    <select id="reg-channel" name="preferred_channel">
                        <?php foreach (Channel::cases() as $ch): ?>
                            <option value="<?= Format::e($ch->value) ?>"><?= Format::e($ch->label()) ?></option>
                        <?php endforeach; ?>
                    </select>
                </div>
                <div class="field">
                    <label for="reg-plan">Membership plan</label>
                    <select id="reg-plan" name="plan_type">
                        <option value="monthly" data-price="<?= $monthlyDefault ?>">Monthly (<?= Format::peso($monthlyDefault) ?>)</option>
                        <option value="annual" data-price="<?= $annualDefault ?>">Annual (<?= Format::peso($annualDefault) ?>)</option>
                    </select>
                </div>
                <div class="field">
                    <label for="reg-amount">Amount paid (PHP)</label>
                    <input id="reg-amount" type="number" inputmode="numeric" name="amount_php" value="<?= $monthlyDefault ?>" min="0" required>
                </div>
                <div class="field">
                    <label for="reg-method">Payment method</label>
                    <select id="reg-method" name="payment_method">
                        <option value="Cash">Cash</option>
                        <option value="GCash">GCash</option>
                        <option value="Maya">Maya</option>
                        <option value="Card">Card</option>
                        <option value="Bank Transfer">Bank Transfer</option>
                    </select>
                </div>
                <div class="field">
                    <label for="reg-ref">Receipt or reference no.</label>
                    <input id="reg-ref" type="text" name="reference_no" maxlength="80" placeholder="GC-102938">
                </div>
                <div class="field">
                    <label for="reg-start">Registration date</label>
                    <input id="reg-start" type="date" name="starts_on" value="<?= Format::e($now->format('Y-m-d')) ?>" required>
                </div>
                <div class="field">
                    <label for="reg-notes">Notes</label>
                    <input id="reg-notes" type="text" name="notes" maxlength="500" placeholder="Fitness goal or locker">
                </div>
            </div>
        </div>
        <div class="modal-foot">
            <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
            <button type="submit" class="btn btn-primary">Save &amp; record payment</button>
        </div>
    </form>
</dialog>

<dialog id="modal-renew" class="modal">
    <form method="post" action="index.php?tab=<?= Format::e($tab) ?>">
        <input type="hidden" name="csrf_token" value="<?= Format::e($csrf) ?>">
        <input type="hidden" name="action" value="renew_membership">
        <input type="hidden" id="renew-member-id" name="member_id" value="">
        <div class="modal-head">
            <h2 class="modal-title">Renew membership · <span id="renew-member-label"></span></h2>
            <button type="button" class="btn btn-ghost btn-sm" data-close-modal>Close</button>
        </div>
        <div class="modal-body">
            <div class="form-grid">
                <div class="field">
                    <label for="renew-plan">Renewal plan</label>
                    <select id="renew-plan" name="plan_type">
                        <option value="monthly" data-price="<?= $monthlyDefault ?>">Monthly (+1 month)</option>
                        <option value="annual" data-price="<?= $annualDefault ?>">Annual (+1 year)</option>
                    </select>
                </div>
                <div class="field">
                    <label for="renew-amount">Amount paid (PHP)</label>
                    <input id="renew-amount" type="number" inputmode="numeric" name="amount_php" value="<?= $monthlyDefault ?>" min="0" required>
                </div>
                <div class="field">
                    <label for="renew-method">Payment method</label>
                    <select id="renew-method" name="payment_method">
                        <option value="Cash">Cash</option>
                        <option value="GCash">GCash</option>
                        <option value="Maya">Maya</option>
                        <option value="Card">Card</option>
                        <option value="Bank Transfer">Bank Transfer</option>
                    </select>
                </div>
                <div class="field">
                    <label for="renew-ref">Receipt or reference no.</label>
                    <input id="renew-ref" type="text" name="reference_no" maxlength="80" placeholder="OR / GCash ref">
                </div>
            </div>
        </div>
        <div class="modal-foot">
            <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
            <button type="submit" class="btn btn-brand">Confirm renewal</button>
        </div>
    </form>
</dialog>

<?php self::renderMemberDrawer($inspected, $now, $tab, $csrf); ?>

<?php if (is_array($flash) && isset($flash['message'])): ?>
    <div id="flash-toast" class="toast <?= ($flash['type'] ?? '') === 'error' ? 'is-error' : '' ?>" role="status">
        <span><?= Format::e((string) $flash['message']) ?></span>
    </div>
<?php endif; ?>

<script src="assets/app.js"></script>
</body>
</html>
        <?php
        return (string) ob_get_clean();
    }

    private static function renderOverview(array $metrics, array $todayCheckins, string $csrf): void
    {
        $counts = $metrics['counts'];
        $sales = $metrics['sales'];
        $attendance = $metrics['attendance'];
        $queues = $metrics['queues'];
        ?>
        <section class="kpi-grid" aria-label="Membership summary">
            <div class="card">
                <div class="kpi-label">
                    <span>Active memberships</span>
                    <span class="badge badge-emerald">Valid</span>
                </div>
                <div class="kpi-value"><?= number_format((int) $counts['active_valid']) ?></div>
                <div class="kpi-meta">
                    <span><?= number_format((int) $counts['active_monthly']) ?> monthly</span>
                    <span>·</span>
                    <span><?= number_format((int) $counts['active_annual']) ?> annual</span>
                </div>
            </div>

            <div class="card">
                <div class="kpi-label">
                    <span>Expiring within 7 days</span>
                    <span class="badge badge-amber">Due soon</span>
                </div>
                <div class="kpi-value"><?= number_format((int) $counts['expiring_window']) ?></div>
                <div class="kpi-meta">
                    <span><?= number_format((int) $counts['expiring_monthly']) ?> monthly</span>
                    <span>·</span>
                    <span><?= number_format((int) $counts['expiring_annual']) ?> annual</span>
                    <?php if ((int) $counts['expires_today'] > 0): ?>
                        <span>· <?= number_format((int) $counts['expires_today']) ?> today</span>
                    <?php endif; ?>
                </div>
            </div>

            <div class="card">
                <div class="kpi-label">
                    <span>Expired &amp; unrenewed</span>
                    <span class="badge badge-rose">Follow up</span>
                </div>
                <div class="kpi-value"><?= number_format((int) $counts['expired_unrenewed']) ?></div>
                <div class="kpi-meta">
                    <a href="index.php?tab=members&amp;filter=expired" style="color: inherit;">View unrenewed list →</a>
                </div>
            </div>

            <div class="card">
                <div class="kpi-label">
                    <span>Inactive (30+ days absent)</span>
                    <span class="badge badge-orange">Win-back</span>
                </div>
                <div class="kpi-value"><?= number_format((int) $counts['inactive_30d']) ?></div>
                <div class="kpi-meta">
                    <span>Auto-detected no-shows ≥ 30d</span>
                </div>
            </div>
        </section>

        <section class="sales-grid" aria-label="Sales and member cohorts">
            <div class="card">
                <div class="kpi-label"><span>Daily sales (today)</span></div>
                <div class="kpi-value"><?= Format::peso((int) $sales['daily']) ?></div>
                <div class="kpi-meta"><span>Registrations &amp; renewals today</span></div>
            </div>
            <div class="card">
                <div class="kpi-label"><span>Weekly sales (last 7 days)</span></div>
                <div class="kpi-value"><?= Format::peso((int) $sales['weekly']) ?></div>
                <div class="kpi-meta"><span>Rolling 7-day collections</span></div>
            </div>
            <div class="card">
                <div class="kpi-label"><span>Monthly sales (this month)</span></div>
                <div class="kpi-value"><?= Format::peso((int) $sales['monthly']) ?></div>
                <div class="kpi-meta">
                    <span><?= number_format((int) $sales['monthly_new_tx']) ?> new</span>
                    <span>·</span>
                    <span><?= number_format((int) $sales['monthly_renewal_tx']) ?> renewals</span>
                </div>
            </div>
            <div class="card">
                <div class="kpi-label"><span>New vs. returning members</span></div>
                <div class="kpi-value">
                    <?= number_format((int) $counts['new_this_month']) ?>
                    <span style="font-size: 0.95rem; font-weight: 520; color: var(--text-muted);">new this mo</span>
                </div>
                <div class="kpi-meta">
                    <span><?= number_format((int) $counts['first_time_members']) ?> first-time</span>
                    <span>·</span>
                    <span><?= number_format((int) $counts['returning_members']) ?> returning</span>
                </div>
            </div>
        </section>

        <section class="split-grid">
            <div class="card">
                <div class="section-head">
                    <div>
                        <h2 class="section-title">Today's customer traffic</h2>
                        <p class="section-desc"><?= Format::plural((int) $attendance['today_total'], 'check-in') ?> recorded between 5:00 AM and 9:00 PM.</p>
                    </div>
                    <a href="index.php?tab=attendance" class="btn btn-secondary btn-sm">Full log</a>
                </div>
                <?php self::renderHourlyChart($attendance['hourly']); ?>
            </div>

            <div class="card">
                <div class="section-head">
                    <div>
                        <h2 class="section-title">7-day daily attendance</h2>
                        <p class="section-desc">Daily foot traffic trend over the past week.</p>
                    </div>
                </div>
                <?php self::renderDailyTrendChart($attendance['daily_trend']); ?>
            </div>
        </section>

        <section class="equal-grid">
            <div class="card">
                <div class="section-head">
                    <div>
                        <h2 class="section-title">Due for renewal &amp; expired unrenewed</h2>
                        <p class="section-desc">Members expiring within 7 days or past expiration without renewal.</p>
                    </div>
                    <span class="badge badge-rose"><?= Format::plural(count($queues['due_for_renewal']), 'member') ?></span>
                </div>

                <?php if ($queues['due_for_renewal'] === []): ?>
                    <div class="empty-state">All memberships are up to date.</div>
                <?php else: ?>
                    <div class="queue-list">
                        <?php foreach (array_slice($queues['due_for_renewal'], 0, 7) as $m): ?>
                            <?php
                            $triggerForQuick = match (true) {
                                $m->daysRemaining >= 5 => TriggerType::Expiry7Days,
                                $m->daysRemaining >= 1 => TriggerType::Expiry3Days,
                                default => TriggerType::ExpiryToday,
                            };
                            $channel = $m->bestAvailableChannel();
                            ?>
                            <div class="queue-row">
                                <div class="member-cell">
                                    <div class="avatar"><?= Format::e($m->initials()) ?></div>
                                    <div class="member-info">
                                        <div class="member-name">
                                            <a href="index.php?tab=overview&amp;inspect=<?= $m->id ?>" style="color: inherit; text-decoration: none;">
                                                <?= Format::e($m->fullName) ?>
                                            </a>
                                        </div>
                                        <div class="member-sub tabular">
                                            <?= Format::e($m->memberCode) ?> · <?= Format::e($m->planType->label()) ?> · Exp <?= Format::e(Format::dateShort($m->expiresOn)) ?>
                                        </div>
                                    </div>
                                </div>
                                <div class="row-actions">
                                    <span class="badge badge-<?= Format::e($m->state->badgeTone()) ?>">
                                        <?= Format::e(Format::daysBadgeText($m->daysRemaining)) ?>
                                    </span>
                                    <button
                                        type="button"
                                        class="btn btn-secondary btn-sm"
                                        data-renew-member="<?= $m->id ?>"
                                        data-member-name="<?= Format::e($m->fullName) ?>"
                                        data-member-plan="<?= Format::e($m->planType->value) ?>"
                                    >Renew</button>
                                    <form method="post" action="index.php?tab=overview" style="margin:0;">
                                        <input type="hidden" name="csrf_token" value="<?= Format::e($csrf) ?>">
                                        <input type="hidden" name="action" value="send_manual_reminder">
                                        <input type="hidden" name="member_id" value="<?= $m->id ?>">
                                        <input type="hidden" name="trigger_type" value="<?= Format::e($triggerForQuick->value) ?>">
                                        <input type="hidden" name="channel" value="<?= Format::e($channel->value) ?>">
                                        <button type="submit" class="btn btn-ghost btn-sm" title="Send via <?= Format::e($channel->label()) ?>">
                                            Remind (<?= Format::e($channel->label()) ?>)
                                        </button>
                                    </form>
                                </div>
                            </div>
                        <?php endforeach; ?>
                    </div>
                <?php endif; ?>
            </div>

            <div class="card">
                <div class="section-head">
                    <div>
                        <h2 class="section-title">30-day inactive members</h2>
                        <p class="section-desc">Automatic detection of members who have not visited for 30 or more days.</p>
                    </div>
                    <span class="badge badge-orange"><?= Format::plural(count($queues['inactive_30d']), 'member') ?></span>
                </div>

                <?php if ($queues['inactive_30d'] === []): ?>
                    <div class="empty-state">No members have been absent for 30+ days.</div>
                <?php else: ?>
                    <div class="queue-list">
                        <?php foreach (array_slice($queues['inactive_30d'], 0, 7) as $m): ?>
                            <?php $channel = $m->bestAvailableChannel(); ?>
                            <div class="queue-row">
                                <div class="member-cell">
                                    <div class="avatar"><?= Format::e($m->initials()) ?></div>
                                    <div class="member-info">
                                        <div class="member-name">
                                            <a href="index.php?tab=overview&amp;inspect=<?= $m->id ?>" style="color: inherit; text-decoration: none;">
                                                <?= Format::e($m->fullName) ?>
                                            </a>
                                        </div>
                                        <div class="member-sub tabular">
                                            Last activity <?= Format::e(Format::dateShort($m->activityAnchorDate)) ?> · <?= Format::e($m->state->label()) ?>
                                        </div>
                                    </div>
                                </div>
                                <div class="row-actions">
                                    <span class="badge badge-orange"><?= $m->daysSinceActivity ?>d absent</span>
                                    <form method="post" action="index.php?tab=overview" style="margin:0;">
                                        <input type="hidden" name="csrf_token" value="<?= Format::e($csrf) ?>">
                                        <input type="hidden" name="action" value="send_manual_reminder">
                                        <input type="hidden" name="member_id" value="<?= $m->id ?>">
                                        <input type="hidden" name="trigger_type" value="<?= Format::e(TriggerType::Inactive30Days->value) ?>">
                                        <input type="hidden" name="channel" value="<?= Format::e($channel->value) ?>">
                                        <button type="submit" class="btn btn-secondary btn-sm">
                                            Send win-back (<?= Format::e($channel->label()) ?>)
                                        </button>
                                    </form>
                                </div>
                            </div>
                        <?php endforeach; ?>
                    </div>
                <?php endif; ?>
            </div>
        </section>
        <?php
    }

    private static function renderMembers(array $ctx, string $csrf): void
    {
        $metrics = $ctx['metrics'];
        $counts = $metrics['counts'];
        $filter = (string) $ctx['filter'];
        $search = (string) $ctx['search'];
        $now = $ctx['now'];
        $recentPayments = $ctx['recentPayments'];

        $filtered = array_values(array_filter(
            $metrics['snapshots'],
            static function (MemberSnapshot $m) use ($filter, $search): bool {
                $matchesFilter = match ($filter) {
                    'active' => $m->state === MembershipState::Active,
                    'expiring' => $m->state === MembershipState::ExpiringSoon || $m->state === MembershipState::ExpiresToday,
                    'expired' => $m->state === MembershipState::Expired,
                    'inactive' => $m->isInactive30Days,
                    'new' => !$m->isReturning,
                    'returning' => $m->isReturning,
                    default => true,
                };
                if (!$matchesFilter) {
                    return false;
                }
                if ($search === '') {
                    return true;
                }
                $haystack = mb_strtolower($m->fullName . ' ' . $m->memberCode . ' ' . $m->phone . ' ' . $m->email);
                return str_contains($haystack, mb_strtolower($search));
            }
        ));

        $pills = [
            'all' => ['All', $counts['total']],
            'active' => ['Active', $counts['active_valid'] - $counts['expiring_window']],
            'expiring' => ['Expiring ≤7d', $counts['expiring_window']],
            'expired' => ['Expired unrenewed', $counts['expired_unrenewed']],
            'inactive' => ['Inactive 30d+', $counts['inactive_30d']],
            'new' => ['First-time', $counts['first_time_members']],
            'returning' => ['Returning', $counts['returning_members']],
        ];
        ?>
        <section class="card">
            <div class="filter-bar">
                <div class="pill-group">
                    <?php foreach ($pills as $key => [$label, $pillCount]): ?>
                        <a
                            href="index.php?tab=members&amp;filter=<?= Format::e($key) ?><?= $search !== '' ? '&amp;q=' . rawurlencode($search) : '' ?>"
                            class="filter-pill <?= $filter === $key ? 'is-active' : '' ?>"
                        >
                            <span><?= Format::e($label) ?></span>
                            <span class="tabular" style="opacity:0.75;"><?= number_format(max(0, (int) $pillCount)) ?></span>
                        </a>
                    <?php endforeach; ?>
                </div>

                <form method="get" action="index.php" style="display:flex; gap:0.4rem;">
                    <input type="hidden" name="tab" value="members">
                    <input type="hidden" name="filter" value="<?= Format::e($filter) ?>">
                    <input
                        type="search"
                        name="q"
                        value="<?= Format::e($search) ?>"
                        placeholder="Search name, code, phone"
                        enterkeyhint="search"
                        style="height:36px; width:220px;"
                    >
                    <button type="submit" class="btn btn-secondary" style="height:36px;">Filter</button>
                </form>
            </div>

            <?php if ($filtered === []): ?>
                <div class="empty-state">No members matched the selected filter.</div>
            <?php else: ?>
                <div class="table-wrap">
                    <table class="data-table">
                        <thead>
                            <tr>
                                <th>Member</th>
                                <th>Plan &amp; Cohort</th>
                                <th>Registered / Current Cycle</th>
                                <th>Expiration</th>
                                <th>Last Visit</th>
                                <th>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            <?php foreach ($filtered as $m): ?>
                                <tr>
                                    <td>
                                        <div class="member-cell">
                                            <div class="avatar"><?= Format::e($m->initials()) ?></div>
                                            <div class="member-info">
                                                <div class="member-name">
                                                    <a href="index.php?tab=members&amp;filter=<?= Format::e($filter) ?>&amp;inspect=<?= $m->id ?>" style="color:inherit; text-decoration:none;">
                                                        <?= Format::e($m->fullName) ?>
                                                    </a>
                                                </div>
                                                <div class="member-sub tabular">
                                                    <?= Format::e($m->memberCode) ?>
                                                    <?php if ($m->phone !== ''): ?> · <?= Format::e($m->phone) ?><?php endif; ?>
                                                    <?php if ($m->email !== ''): ?> · <?= Format::e($m->email) ?><?php endif; ?>
                                                </div>
                                            </div>
                                        </div>
                                    </td>
                                    <td>
                                        <div style="display:flex; flex-wrap:wrap; gap:0.3rem;">
                                            <span class="badge badge-neutral"><?= Format::e($m->planType->label()) ?></span>
                                            <?php if ($m->isReturning): ?>
                                                <span class="badge badge-blue">Returning (<?= $m->cycleCount ?>x)</span>
                                            <?php else: ?>
                                                <span class="badge badge-neutral">New registration</span>
                                            <?php endif; ?>
                                        </div>
                                    </td>
                                    <td class="tabular">
                                        <div>Joined <?= Format::e(Format::dateShort($m->joinedOn)) ?></div>
                                        <div class="member-sub">Cycle start <?= Format::e(Format::dateShort($m->startsOn)) ?></div>
                                    </td>
                                    <td class="tabular">
                                        <div><?= Format::e(Format::dateShort($m->expiresOn)) ?></div>
                                        <div style="margin-top:0.2rem;">
                                            <span class="badge badge-<?= Format::e($m->state->badgeTone()) ?>">
                                                <?= Format::e($m->state->label()) ?> · <?= Format::e(Format::daysBadgeText($m->daysRemaining)) ?>
                                            </span>
                                        </div>
                                    </td>
                                    <td class="tabular">
                                        <div><?= Format::e(Format::smartVisit($m->lastCheckinAt, $now)) ?></div>
                                        <div class="member-sub">
                                            <?= Format::plural($m->totalCheckins, 'visit') ?>
                                            <?php if ($m->isInactive30Days): ?>
                                                · <span style="color: var(--orange-text); font-weight:600;"><?= $m->daysSinceActivity ?>d inactive</span>
                                            <?php endif; ?>
                                        </div>
                                    </td>
                                    <td>
                                        <div class="row-actions">
                                            <form method="post" action="index.php?tab=members&amp;filter=<?= Format::e($filter) ?>" style="margin:0;">
                                                <input type="hidden" name="csrf_token" value="<?= Format::e($csrf) ?>">
                                                <input type="hidden" name="action" value="checkin">
                                                <input type="hidden" name="query" value="<?= Format::e($m->memberCode) ?>">
                                                <button type="submit" class="btn btn-secondary btn-sm">Check in</button>
                                            </form>
                                            <button
                                                type="button"
                                                class="btn btn-secondary btn-sm"
                                                data-renew-member="<?= $m->id ?>"
                                                data-member-name="<?= Format::e($m->fullName) ?>"
                                                data-member-plan="<?= Format::e($m->planType->value) ?>"
                                            >Renew</button>
                                            <a href="index.php?tab=members&amp;filter=<?= Format::e($filter) ?>&amp;inspect=<?= $m->id ?>" class="btn btn-ghost btn-sm">History</a>
                                        </div>
                                    </td>
                                </tr>
                            <?php endforeach; ?>
                        </tbody>
                    </table>
                </div>
            <?php endif; ?>
        </section>

        <section class="card">
            <div class="section-head">
                <div>
                    <h2 class="section-title">Membership payment records</h2>
                    <p class="section-desc">Chronological ledger of registrations and renewals.</p>
                </div>
            </div>
            <?php if ($recentPayments === []): ?>
                <div class="empty-state">No payment records logged yet.</div>
            <?php else: ?>
                <div class="table-wrap">
                    <table class="data-table">
                        <thead>
                            <tr>
                                <th>Date &amp; Time</th>
                                <th>Member</th>
                                <th>Type</th>
                                <th>Coverage</th>
                                <th>Method &amp; Ref</th>
                                <th>Amount</th>
                            </tr>
                        </thead>
                        <tbody>
                            <?php foreach ($recentPayments as $pay): ?>
                                <tr>
                                    <td class="tabular"><?= Format::e((new DateTimeImmutable((string) $pay['paid_at']))->format('M j, Y · g:i A')) ?></td>
                                    <td>
                                        <span style="font-weight:600;"><?= Format::e((string) $pay['full_name']) ?></span>
                                        <span class="member-sub tabular"> (<?= Format::e((string) $pay['member_code']) ?>)</span>
                                    </td>
                                    <td>
                                        <span class="badge <?= (int) $pay['is_renewal'] === 1 ? 'badge-blue' : 'badge-emerald' ?>">
                                            <?= (int) $pay['is_renewal'] === 1 ? 'Renewal' : 'New registration' ?> · <?= Format::e(ucfirst((string) $pay['plan_type'])) ?>
                                        </span>
                                    </td>
                                    <td class="tabular"><?= Format::e(Format::dateShort((string) $pay['starts_on'])) ?> → <?= Format::e(Format::dateShort((string) $pay['expires_on'])) ?></td>
                                    <td class="tabular">
                                        <?= Format::e((string) $pay['payment_method']) ?>
                                        <?php if ((string) $pay['reference_no'] !== ''): ?>
                                            <span class="member-sub"> · <?= Format::e((string) $pay['reference_no']) ?></span>
                                        <?php endif; ?>
                                    </td>
                                    <td class="tabular" style="font-weight:650;"><?= Format::peso((int) $pay['amount_php']) ?></td>
                                </tr>
                            <?php endforeach; ?>
                        </tbody>
                    </table>
                </div>
            <?php endif; ?>
        </section>
        <?php
    }

    private static function renderAttendance(array $metrics, array $todayCheckins, string $csrf): void
    {
        $attendance = $metrics['attendance'];
        ?>
        <section class="split-grid">
            <div class="card">
                <div class="section-head">
                    <div>
                        <h2 class="section-title">Hourly customer traffic (today)</h2>
                        <p class="section-desc">Identify peak gym hours for staffing and equipment readiness.</p>
                    </div>
                    <span class="badge badge-emerald"><?= Format::plural((int) $attendance['today_total'], 'visit') ?> today</span>
                </div>
                <?php self::renderHourlyChart($attendance['hourly']); ?>
            </div>

            <div class="card">
                <div class="section-head">
                    <div>
                        <h2 class="section-title">7-day attendance volume</h2>
                        <p class="section-desc">Daily check-in count across the last 7 days.</p>
                    </div>
                </div>
                <?php self::renderDailyTrendChart($attendance['daily_trend']); ?>
            </div>
        </section>

        <section class="card">
            <div class="section-head">
                <div>
                    <h2 class="section-title">Today's attendance log</h2>
                    <p class="section-desc">Live front-desk check-in stream.</p>
                </div>
            </div>
            <?php if ($todayCheckins === []): ?>
                <div class="empty-state">No check-ins recorded today yet. Use the top check-in bar to log arrivals.</div>
            <?php else: ?>
                <div class="table-wrap">
                    <table class="data-table">
                        <thead>
                            <tr>
                                <th>Time</th>
                                <th>Member</th>
                                <th>Member Code</th>
                                <th>Entry Point</th>
                                <th>Profile</th>
                            </tr>
                        </thead>
                        <tbody>
                            <?php foreach ($todayCheckins as $log): ?>
                                <tr>
                                    <td class="tabular" style="font-weight:600;">
                                        <?= Format::e((new DateTimeImmutable((string) $log['checked_in_at']))->format('g:i A')) ?>
                                    </td>
                                    <td><?= Format::e((string) $log['full_name']) ?></td>
                                    <td class="tabular"><?= Format::e((string) $log['member_code']) ?></td>
                                    <td><span class="badge badge-neutral"><?= Format::e(ucfirst((string) $log['source'])) ?></span></td>
                                    <td>
                                        <a href="index.php?tab=attendance&amp;inspect=<?= (int) $log['member_id'] ?>" class="btn btn-ghost btn-sm">View history</a>
                                    </td>
                                </tr>
                            <?php endforeach; ?>
                        </tbody>
                    </table>
                </div>
            <?php endif; ?>
        </section>
        <?php
    }

    private static function renderReminders(array $ctx, string $csrf): void
    {
        $templates = $ctx['templates'];
        $dispatches = $ctx['dispatches'];
        $smsLive = app_env('SEMAPHORE_API_KEY') !== '';
        $emailLive = app_env('RESEND_API_KEY') !== '';
        $messengerLive = app_env('META_PAGE_ACCESS_TOKEN') !== '';
        $tokens = ['{{Name}}', '{{GymName}}', '{{PlanType}}', '{{ExpiryDate}}', '{{DaysLeft}}', '{{DaysSinceVisit}}', '{{MemberCode}}'];
        ?>
        <section class="card">
            <div class="section-head" style="margin-bottom:0.5rem;">
                <div>
                    <h2 class="section-title">Automated reminder engine &amp; channel integrations</h2>
                    <p class="section-desc">Evaluates 7-day, 3-day, and expiration-day alerts plus 30-day inactive win-back messages without duplicate sends.</p>
                </div>
                <div class="row-actions">
                    <form method="post" action="index.php?tab=reminders" style="margin:0;">
                        <input type="hidden" name="csrf_token" value="<?= Format::e($csrf) ?>">
                        <input type="hidden" name="action" value="run_reminders">
                        <button type="submit" class="btn btn-primary">Run reminder check now</button>
                    </form>
                </div>
            </div>

            <div style="display:flex; flex-wrap:wrap; gap:0.5rem; margin-top:0.75rem;">
                <span class="badge <?= $smsLive ? 'badge-emerald' : 'badge-neutral' ?>">
                    SMS (Semaphore PH): <?= $smsLive ? 'Live connected' : 'Outbox preview mode' ?>
                </span>
                <span class="badge <?= $emailLive ? 'badge-emerald' : 'badge-neutral' ?>">
                    Email (Resend): <?= $emailLive ? 'Live connected' : 'Outbox preview mode' ?>
                </span>
                <span class="badge <?= $messengerLive ? 'badge-emerald' : 'badge-neutral' ?>">
                    Messenger (Meta API): <?= $messengerLive ? 'Live connected' : 'Outbox preview mode' ?>
                </span>
                <span class="badge badge-blue tabular">Cron CLI: php bin/run-reminders.php</span>
            </div>
        </section>

        <section class="template-grid">
            <?php foreach ($templates as $typeKey => $tpl): ?>
                <?php $textareaId = 'tpl-body-' . $typeKey; ?>
                <div class="card">
                    <form method="post" action="index.php?tab=reminders">
                        <input type="hidden" name="csrf_token" value="<?= Format::e($csrf) ?>">
                        <input type="hidden" name="action" value="save_template">
                        <input type="hidden" name="trigger_type" value="<?= Format::e($typeKey) ?>">

                        <div class="section-head">
                            <div>
                                <h3 class="section-title"><?= Format::e((string) $tpl['label']) ?></h3>
                                <p class="section-desc tabular">Trigger ID: <?= Format::e($typeKey) ?></p>
                            </div>
                            <label style="display:inline-flex; align-items:center; gap:0.4rem; font-size:0.8rem; font-weight:560;">
                                <input type="checkbox" name="is_enabled" value="1" <?= (int) $tpl['is_enabled'] === 1 ? 'checked' : '' ?>>
                                Enabled
                            </label>
                        </div>

                        <div class="field" style="margin-bottom:0.65rem;">
                            <label for="tpl-subj-<?= Format::e($typeKey) ?>">Email subject</label>
                            <input
                                id="tpl-subj-<?= Format::e($typeKey) ?>"
                                type="text"
                                name="subject"
                                value="<?= Format::e((string) $tpl['subject']) ?>"
                                required
                            >
                        </div>

                        <div class="field">
                            <label for="<?= Format::e($textareaId) ?>">SMS / Email / Messenger template</label>
                            <textarea id="<?= Format::e($textareaId) ?>" name="body_template" required><?= Format::e((string) $tpl['body_template']) ?></textarea>
                            <div class="var-chips">
                                <?php foreach ($tokens as $tok): ?>
                                    <button
                                        type="button"
                                        class="var-chip"
                                        data-insert-var="<?= Format::e($tok) ?>"
                                        data-target="<?= Format::e($textareaId) ?>"
                                    ><?= Format::e($tok) ?></button>
                                <?php endforeach; ?>
                            </div>
                        </div>

                        <div style="margin-top:0.85rem; display:flex; justify-content:flex-end;">
                            <button type="submit" class="btn btn-secondary btn-sm">Save template</button>
                        </div>
                    </form>
                </div>
            <?php endforeach; ?>
        </section>

        <section class="card">
            <div class="section-head">
                <div>
                    <h2 class="section-title">Sent &amp; queued notifications log</h2>
                    <p class="section-desc">Audit trail of automated and manual reminders across SMS, Email, and Messenger.</p>
                </div>
            </div>

            <?php if ($dispatches === []): ?>
                <div class="empty-state">No reminders dispatched yet.</div>
            <?php else: ?>
                <div class="table-wrap">
                    <table class="data-table">
                        <thead>
                            <tr>
                                <th>Dispatched</th>
                                <th>Member</th>
                                <th>Trigger</th>
                                <th>Channel &amp; Recipient</th>
                                <th>Message</th>
                                <th>Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            <?php foreach ($dispatches as $d): ?>
                                <?php
                                $trigEnum = TriggerType::tryFrom((string) $d['trigger_type']);
                                $chanEnum = Channel::tryFrom((string) $d['channel']);
                                ?>
                                <tr>
                                    <td class="tabular" style="white-space:nowrap;">
                                        <?= Format::e((new DateTimeImmutable((string) $d['dispatched_at']))->format('M j · g:i A')) ?>
                                    </td>
                                    <td>
                                        <span style="font-weight:600;"><?= Format::e((string) $d['full_name']) ?></span>
                                        <div class="member-sub tabular"><?= Format::e((string) $d['member_code']) ?></div>
                                    </td>
                                    <td>
                                        <span class="badge badge-neutral">
                                            <?= Format::e($trigEnum ? $trigEnum->label() : (string) $d['trigger_type']) ?>
                                        </span>
                                    </td>
                                    <td>
                                        <span class="badge badge-blue"><?= Format::e($chanEnum ? $chanEnum->label() : strtoupper((string) $d['channel'])) ?></span>
                                        <div class="member-sub tabular"><?= Format::e((string) $d['recipient']) ?></div>
                                    </td>
                                    <td style="max-width: 44ch; overflow-wrap: anywhere;">
                                        <?= Format::e((string) $d['rendered_message']) ?>
                                    </td>
                                    <td>
                                        <span class="badge <?= (string) $d['delivery_status'] === 'sent_live' ? 'badge-emerald' : 'badge-amber' ?>">
                                            <?= Format::e((string) $d['delivery_status']) ?>
                                        </span>
                                    </td>
                                </tr>
                            <?php endforeach; ?>
                        </tbody>
                    </table>
                </div>
            <?php endif; ?>
        </section>
        <?php
    }

    private static function renderHourlyChart(array $hourly): void
    {
        $max = max(1, ...array_values($hourly));
        ?>
        <div class="traffic-bars" role="img" aria-label="Hourly customer check-in bar chart">
            <?php foreach ($hourly as $hour => $visits): ?>
                <?php
                $pct = $visits === 0 ? 0 : max(10, (int) round(($visits / $max) * 100));
                $hourLabel = $hour === 12 ? '12p' : ($hour > 12 ? ($hour - 12) . 'p' : $hour . 'a');
                ?>
                <div class="bar-col">
                    <span class="bar-count"><?= $visits > 0 ? $visits : '' ?></span>
                    <div class="bar-track">
                        <div
                            class="bar-fill <?= $visits === 0 ? 'is-zero' : '' ?>"
                            style="height: <?= $pct ?>%;"
                        ></div>
                    </div>
                    <span class="bar-label"><?= Format::e($hourLabel) ?></span>
                </div>
            <?php endforeach; ?>
        </div>
        <?php
    }

    private static function renderDailyTrendChart(array $dailyTrend): void
    {
        $counts = array_map(static fn (array $d): int => (int) $d['visits'], $dailyTrend);
        $max = max(1, ...$counts);
        ?>
        <div class="trend-bars" role="img" aria-label="Seven day attendance bar chart">
            <?php foreach ($dailyTrend as $day): ?>
                <?php
                $v = (int) $day['visits'];
                $pct = $v === 0 ? 0 : max(12, (int) round(($v / $max) * 100));
                ?>
                <div class="bar-col">
                    <span class="bar-count"><?= $v ?></span>
                    <div class="bar-track">
                        <div
                            class="bar-fill is-brand <?= $v === 0 ? 'is-zero' : '' ?>"
                            style="height: <?= $pct ?>%;"
                        ></div>
                    </div>
                    <span class="bar-label"><?= Format::e((string) $day['label']) ?></span>
                </div>
            <?php endforeach; ?>
        </div>
        <?php
    }

    private static function renderMemberDrawer(?array $inspected, DateTimeImmutable $now, string $tab, string $csrf): void
    {
        $isOpen = $inspected !== null;
        ?>
        <div id="drawer-backdrop" class="drawer-backdrop <?= $isOpen ? 'is-open' : '' ?>"></div>
        <aside id="member-drawer" class="drawer <?= $isOpen ? 'is-open' : '' ?>" aria-label="Member history and ledger">
            <?php if ($inspected !== null): ?>
                <?php $m = $inspected['snapshot']; ?>
                <div class="modal-head">
                    <div>
                        <h2 class="modal-title"><?= Format::e($m->fullName) ?></h2>
                        <div class="member-sub tabular"><?= Format::e($m->memberCode) ?> · Joined <?= Format::e(Format::dateShort($m->joinedOn)) ?></div>
                    </div>
                    <button type="button" class="btn btn-ghost btn-sm" data-close-drawer>Close</button>
                </div>

                <div class="drawer-content">
                    <div style="display:flex; flex-wrap:wrap; gap:0.4rem;">
                        <span class="badge badge-<?= Format::e($m->state->badgeTone()) ?>">
                            <?= Format::e($m->state->label()) ?> (<?= Format::e(Format::daysBadgeText($m->daysRemaining)) ?>)
                        </span>
                        <span class="badge badge-neutral"><?= Format::e($m->planType->label()) ?> plan</span>
                        <span class="badge badge-blue"><?= $m->isReturning ? 'Returning member' : 'First-time registration' ?></span>
                        <?php if ($m->isInactive30Days): ?>
                            <span class="badge badge-orange"><?= $m->daysSinceActivity ?> days inactive</span>
                        <?php endif; ?>
                    </div>

                    <div class="card" style="background: var(--surface-subtle); box-shadow:none; padding:0.85rem;">
                        <div class="member-sub tabular">
                            <div><strong>SMS:</strong> <?= $m->phone !== '' ? Format::e($m->phone) : 'Not set' ?></div>
                            <div><strong>Email:</strong> <?= $m->email !== '' ? Format::e($m->email) : 'Not set' ?></div>
                            <div><strong>Messenger:</strong> <?= $m->messengerPsid !== '' ? Format::e($m->messengerPsid) : 'Not set' ?></div>
                            <?php if ($m->notes !== ''): ?>
                                <div style="margin-top:0.3rem;"><strong>Notes:</strong> <?= Format::e($m->notes) ?></div>
                            <?php endif; ?>
                        </div>
                        <div class="row-actions" style="margin-top:0.75rem;">
                            <button
                                type="button"
                                class="btn btn-brand btn-sm"
                                data-renew-member="<?= $m->id ?>"
                                data-member-name="<?= Format::e($m->fullName) ?>"
                                data-member-plan="<?= Format::e($m->planType->value) ?>"
                            >Renew membership</button>

                            <?php foreach (Channel::cases() as $ch): ?>
                                <?php if ($m->recipientFor($ch) !== ''): ?>
                                    <form method="post" action="index.php?tab=<?= Format::e($tab) ?>&amp;inspect=<?= $m->id ?>" style="margin:0;">
                                        <input type="hidden" name="csrf_token" value="<?= Format::e($csrf) ?>">
                                        <input type="hidden" name="action" value="send_manual_reminder">
                                        <input type="hidden" name="member_id" value="<?= $m->id ?>">
                                        <input type="hidden" name="trigger_type" value="<?= Format::e($m->isInactive30Days ? TriggerType::Inactive30Days->value : ($m->daysRemaining <= 0 ? TriggerType::ExpiryToday->value : TriggerType::Expiry7Days->value)) ?>">
                                        <input type="hidden" name="channel" value="<?= Format::e($ch->value) ?>">
                                        <button type="submit" class="btn btn-secondary btn-sm">Send <?= Format::e($ch->label()) ?></button>
                                    </form>
                                <?php endif; ?>
                            <?php endforeach; ?>
                        </div>
                    </div>

                    <div>
                        <h3 class="section-title" style="margin-bottom:0.5rem;">Membership history &amp; payments</h3>
                        <div class="queue-list">
                            <?php foreach ($inspected['memberships'] as $ms): ?>
                                <div class="queue-row">
                                    <div>
                                        <div style="font-weight:600; font-size:0.84rem;">
                                            <?= (int) $ms['is_renewal'] === 1 ? 'Renewal' : 'Initial registration' ?> · <?= Format::e(ucfirst((string) $ms['plan_type'])) ?>
                                        </div>
                                        <div class="member-sub tabular">
                                            <?= Format::e(Format::dateShort((string) $ms['starts_on'])) ?> → <?= Format::e(Format::dateShort((string) $ms['expires_on'])) ?>
                                            · <?= Format::e((string) $ms['payment_method']) ?>
                                            <?= (string) $ms['reference_no'] !== '' ? ' (' . Format::e((string) $ms['reference_no']) . ')' : '' ?>
                                        </div>
                                    </div>
                                    <div class="tabular" style="font-weight:650; font-size:0.88rem;">
                                        <?= Format::peso((int) $ms['amount_php']) ?>
                                    </div>
                                </div>
                            <?php endforeach; ?>
                        </div>
                    </div>

                    <div>
                        <h3 class="section-title" style="margin-bottom:0.5rem;">Recent attendance (<?= Format::plural($m->totalCheckins, 'total visit') ?>)</h3>
                        <?php if ($inspected['attendance'] === []): ?>
                            <div class="member-sub">No visits logged yet.</div>
                        <?php else: ?>
                            <div class="queue-list">
                                <?php foreach (array_slice($inspected['attendance'], 0, 8) as $att): ?>
                                    <div class="queue-row" style="padding:0.5rem 0.75rem;">
                                        <span class="tabular" style="font-size:0.82rem;">
                                            <?= Format::e((new DateTimeImmutable((string) $att['checked_in_at']))->format('M j, Y · g:i A')) ?>
                                        </span>
                                        <span class="badge badge-neutral"><?= Format::e(ucfirst((string) $att['source'])) ?></span>
                                    </div>
                                <?php endforeach; ?>
                            </div>
                        <?php endif; ?>
                    </div>

                    <div>
                        <h3 class="section-title" style="margin-bottom:0.5rem;">Reminders sent</h3>
                        <?php if ($inspected['notifications'] === []): ?>
                            <div class="member-sub">No reminders sent to this member yet.</div>
                        <?php else: ?>
                            <div class="queue-list">
                                <?php foreach ($inspected['notifications'] as $nt): ?>
                                    <div class="queue-row" style="flex-direction:column; gap:0.3rem;">
                                        <div style="display:flex; justify-content:space-between; width:100%;">
                                            <span class="badge badge-blue"><?= Format::e(strtoupper((string) $nt['channel'])) ?></span>
                                            <span class="member-sub tabular"><?= Format::e((new DateTimeImmutable((string) $nt['dispatched_at']))->format('M j · g:i A')) ?></span>
                                        </div>
                                        <div style="font-size:0.8rem; color:var(--text-secondary); overflow-wrap:anywhere;">
                                            <?= Format::e((string) $nt['rendered_message']) ?>
                                        </div>
                                    </div>
                                <?php endforeach; ?>
                            </div>
                        <?php endif; ?>
                    </div>
                </div>
            <?php endif; ?>
        </aside>
        <?php
    }
}
