<?php

declare(strict_types=1);

namespace App\Views;

use App\Domain\MemberSnapshot;
use App\Domain\MembershipState;
use DateTimeImmutable;

final class MembersView
{
    private static function groups(MemberSnapshot $m): array
    {
        $groups = ['all'];
        if ($m->state->isDueForRenewal()) {
            $groups[] = 'due';
        }
        if ($m->state->isCurrentlyValid()) {
            $groups[] = 'active';
        }
        if ($m->state === MembershipState::ExpiringSoon || $m->state === MembershipState::ExpiresToday) {
            $groups[] = 'expiring';
        }
        if ($m->state === MembershipState::Expired) {
            $groups[] = 'expired';
        }
        if ($m->isInactive30Days) {
            $groups[] = 'inactive';
        }
        $groups[] = $m->isReturning ? 'returning' : 'new';
        return $groups;
    }

    public static function render(array $ctx): void
    {
        $csrf = (string) $ctx['csrf'];
        $metrics = $ctx['metrics'];
        $counts = $metrics['counts'];
        $filter = (string) $ctx['filter'];
        $search = (string) $ctx['search'];
        $now = $ctx['now'];
        $recentPayments = $ctx['recentPayments'];

        $pills = [
            'all' => ['All', $counts['total']],
            'due' => ['Needs renewal', count($metrics['queues']['due_for_renewal'])],
            'expiring' => ['Expiring soon', $counts['expiring_window']],
            'expired' => ['Expired', $counts['expired_unrenewed']],
            'active' => ['Active', $counts['active_valid']],
            'inactive' => ['Away 30+ days', $counts['inactive_30d']],
            'new' => ['First time', $counts['first_time_members']],
            'returning' => ['Returning', $counts['returning_members']],
        ];
        if (!isset($pills[$filter])) {
            $filter = 'all';
        }
        $needle = mb_strtolower(trim($search));

        $rows = [];
        $shown = 0;
        foreach ($metrics['snapshots'] as $m) {
            $groups = self::groups($m);
            $haystack = mb_strtolower($m->fullName . ' ' . $m->memberCode . ' ' . $m->phone . ' ' . $m->email);
            $visible = in_array($filter, $groups, true) && ($needle === '' || str_contains($haystack, $needle));
            if ($visible) {
                $shown++;
            }
            $rows[] = [$m, $groups, $haystack, $visible];
        }
        $base = 'index.php?tab=members';
        $qPart = $search !== '' ? '&amp;q=' . rawurlencode($search) : '';
        ?>
        <section class="card members-card" data-members>
            <div class="members-tools">
                <form method="get" action="index.php" class="members-search" role="search" data-members-search>
                    <input type="hidden" name="tab" value="members">
                    <input type="hidden" name="filter" value="<?= Format::e($filter) ?>" data-members-filter-input>
                    <label for="members-q" class="visually-hidden">Find a member</label>
                    <input
                        id="members-q"
                        type="search"
                        name="q"
                        value="<?= Format::e($search) ?>"
                        placeholder="Find by name, code or phone"
                        autocomplete="off"
                        enterkeyhint="search"
                        data-members-q
                    >
                    <button type="submit" class="btn btn-secondary members-search-btn">Search</button>
                </form>

                <nav class="members-chips" aria-label="Show members">
                    <?php foreach ($pills as $key => [$label, $pillCount]): ?>
                        <a
                            href="<?= $base ?>&amp;filter=<?= Format::e($key) ?><?= $qPart ?>"
                            class="members-chip<?= $filter === $key ? ' is-active' : '' ?>"
                            data-chip="<?= Format::e($key) ?>"
                            <?= $filter === $key ? 'aria-current="true"' : '' ?>
                        >
                            <span><?= Format::e($label) ?></span>
                            <span class="members-chip-count tabular" data-chip-count><?= number_format(max(0, (int) $pillCount)) ?></span>
                        </a>
                    <?php endforeach; ?>
                </nav>
            </div>

            <p class="members-status member-sub tabular" aria-live="polite" data-members-status>
                <?= Format::e(Format::plural($shown, 'member')) ?> shown
            </p>

            <div class="table-wrap">
                <table class="data-table members-table">
                    <thead>
                        <tr>
                            <th>Member</th>
                            <th>Status</th>
                            <th>Expires</th>
                            <th>Last visit</th>
                            <th><span class="visually-hidden">Actions</span></th>
                        </tr>
                    </thead>
                    <tbody>
                        <?php foreach ($rows as [$m, $groups, $haystack, $visible]): ?>
                            <tr
                                class="members-row"
                                data-search="<?= Format::e($haystack) ?>"
                                data-groups="<?= Format::e(implode(' ', $groups)) ?>"
                                <?= $visible ? '' : 'hidden' ?>
                            >
                                <td class="members-who">
                                    <a class="members-open" href="<?= $base ?>&amp;filter=<?= Format::e($filter) ?><?= $qPart ?>&amp;inspect=<?= $m->id ?>">
                                        <span class="avatar" aria-hidden="true"><?= Format::e($m->initials()) ?></span>
                                        <span class="member-info">
                                            <span class="member-name"><?= Format::e($m->fullName) ?></span>
                                            <span class="member-sub tabular"><?= Format::e($m->memberCode) ?><?= $m->phone !== '' ? ', ' . Format::e($m->phone) : '' ?></span>
                                        </span>
                                    </a>
                                </td>
                                <td class="members-state">
                                    <span class="badge badge-<?= Format::e($m->state->badgeTone()) ?>"><?= Format::e($m->state->label()) ?></span>
                                    <span class="member-sub"><?= Format::e($m->planType->label()) ?></span>
                                </td>
                                <td class="members-expiry tabular">
                                    <span class="members-k">Expires</span>
                                    <span><?= Format::e(Format::dateShort($m->expiresOn)) ?></span>
                                    <span class="member-sub"><?= Format::e(Format::daysBadgeText($m->daysRemaining)) ?></span>
                                </td>
                                <td class="members-visit tabular">
                                    <span class="members-k">Last visit</span>
                                    <span><?= Format::e(Format::smartVisit($m->lastCheckinAt, $now)) ?></span>
                                    <?php if ($m->isInactive30Days): ?>
                                        <span class="member-sub members-away"><?= $m->daysSinceActivity ?> days away</span>
                                    <?php else: ?>
                                        <span class="member-sub"><?= Format::e(Format::plural($m->totalCheckins, 'visit')) ?></span>
                                    <?php endif; ?>
                                </td>
                                <td class="members-actions">
                                    <div class="row-actions">
                                        <form method="post" action="<?= $base ?>&amp;filter=<?= Format::e($filter) ?><?= $qPart ?>">
                                            <input type="hidden" name="csrf_token" value="<?= Format::e($csrf) ?>">
                                            <input type="hidden" name="action" value="checkin">
                                            <input type="hidden" name="query" value="<?= Format::e($m->memberCode) ?>">
                                            <button type="submit" class="btn btn-secondary btn-sm">Check in</button>
                                        </form>
                                        <button
                                            type="button"
                                            class="btn btn-sm <?= $m->state === MembershipState::Active ? 'btn-ghost' : 'btn-primary' ?>"
                                            data-renew-member="<?= $m->id ?>"
                                            data-member-name="<?= Format::e($m->fullName) ?>"
                                            data-member-plan="<?= Format::e($m->planType->value) ?>"
                                        >Renew</button>
                                    </div>
                                </td>
                            </tr>
                        <?php endforeach; ?>
                    </tbody>
                </table>
            </div>

            <div class="empty-state" data-members-empty <?= $shown > 0 ? 'hidden' : '' ?>>
                <p>No one matches that.</p>
                <button type="button" class="btn btn-secondary btn-sm" data-open-modal="modal-register">Add a new member</button>
            </div>
        </section>

        <details class="card members-ledger">
            <summary class="members-ledger-head">
                <span class="section-title">Payments</span>
                <span class="member-sub tabular"><?= Format::e(Format::plural(count($recentPayments), 'recent payment')) ?></span>
            </summary>
            <?php if ($recentPayments === []): ?>
                <div class="empty-state">No payments yet.</div>
            <?php else: ?>
                <div class="table-wrap">
                    <table class="data-table members-ledger-table">
                        <thead>
                            <tr>
                                <th>Paid</th>
                                <th>Member</th>
                                <th>Type</th>
                                <th>Covers</th>
                                <th>Method</th>
                                <th class="members-amount">Amount</th>
                            </tr>
                        </thead>
                        <tbody>
                            <?php foreach ($recentPayments as $pay): ?>
                                <tr>
                                    <td class="tabular"><?= Format::e((new DateTimeImmutable((string) $pay['paid_at']))->format('M j, Y g:i A')) ?></td>
                                    <td>
                                        <span class="member-name"><?= Format::e((string) $pay['full_name']) ?></span>
                                        <span class="member-sub tabular"><?= Format::e((string) $pay['member_code']) ?></span>
                                    </td>
                                    <td><?= (int) $pay['is_renewal'] === 1 ? 'Renewal' : 'New member' ?>, <?= Format::e(strtolower((string) $pay['plan_type'])) ?></td>
                                    <td class="tabular"><?= Format::e(Format::dateShort((string) $pay['starts_on'])) ?> to <?= Format::e(Format::dateShort((string) $pay['expires_on'])) ?></td>
                                    <td>
                                        <?= Format::e((string) $pay['payment_method']) ?>
                                        <?php if ((string) $pay['reference_no'] !== ''): ?>
                                            <span class="member-sub tabular"><?= Format::e((string) $pay['reference_no']) ?></span>
                                        <?php endif; ?>
                                    </td>
                                    <td class="tabular members-amount"><?= Format::peso((int) $pay['amount_php']) ?></td>
                                </tr>
                            <?php endforeach; ?>
                        </tbody>
                    </table>
                </div>
            <?php endif; ?>
        </details>
        <?php
    }
}
