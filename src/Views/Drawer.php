<?php

declare(strict_types=1);

namespace App\Views;

use App\Domain\Channel;
use App\Domain\MembershipState;
use App\Domain\TriggerType;
use DateTimeImmutable;

final class Drawer
{
    public static function render(array $ctx): void
    {
        $inspected = $ctx['inspected'];
        $tab = (string) $ctx['tab'];
        $csrf = (string) $ctx['csrf'];
        $isOpen = $inspected !== null;
        ?>
        <div id="drawer-backdrop" class="drawer-backdrop <?= $isOpen ? 'is-open' : '' ?>"></div>
        <aside
            id="member-drawer"
            class="drawer <?= $isOpen ? 'is-open' : '' ?>"
            aria-label="Member details"
            <?= $isOpen ? 'role="dialog" aria-labelledby="drawer-title"' : '' ?>
        >
            <?php if ($inspected !== null): ?>
                <?php
                $m = $inspected['snapshot'];
                $needsRenewal = $m->state !== MembershipState::Active;
                $action = 'index.php?tab=' . rawurlencode($tab) . '&inspect=' . $m->id;
                $trigger = $m->isInactive30Days
                    ? TriggerType::Inactive30Days->value
                    : ($m->daysRemaining <= 0 ? TriggerType::ExpiryToday->value : TriggerType::Expiry7Days->value);
                ?>
                <div class="modal-head drawer-head">
                    <div class="member-cell">
                        <span class="avatar" aria-hidden="true"><?= Format::e($m->initials()) ?></span>
                        <div class="member-info">
                            <h2 id="drawer-title" class="modal-title" tabindex="-1"><?= Format::e($m->fullName) ?></h2>
                            <div class="member-sub tabular"><?= Format::e($m->memberCode) ?></div>
                        </div>
                    </div>
                    <button type="button" class="btn btn-ghost btn-sm" data-close-drawer>Close</button>
                </div>

                <div class="drawer-content">
                    <section class="drawer-status drawer-status-<?= Format::e($m->state->badgeTone()) ?>">
                        <div class="drawer-status-line">
                            <span class="badge badge-<?= Format::e($m->state->badgeTone()) ?>"><?= Format::e($m->state->label()) ?></span>
                            <span class="drawer-days tabular"><?= Format::e(Format::daysBadgeText($m->daysRemaining)) ?></span>
                        </div>
                        <dl class="drawer-facts tabular">
                            <div><dt>Plan</dt><dd><?= Format::e($m->planType->label()) ?></dd></div>
                            <div><dt>Expires</dt><dd><?= Format::e(Format::dateShort($m->expiresOn)) ?></dd></div>
                            <div><dt>Last visit</dt><dd><?= Format::e(Format::smartVisit($m->lastCheckinAt, $ctx['now'])) ?></dd></div>
                            <div><dt>Member since</dt><dd><?= Format::e(Format::dateShort($m->joinedOn)) ?></dd></div>
                        </dl>
                        <?php if ($m->isInactive30Days): ?>
                            <p class="drawer-note">Away <?= $m->daysSinceActivity ?> days</p>
                        <?php endif; ?>
                        <div class="drawer-next">
                            <button
                                type="button"
                                class="btn <?= $needsRenewal ? 'btn-primary' : 'btn-secondary' ?>"
                                data-renew-member="<?= $m->id ?>"
                                data-member-name="<?= Format::e($m->fullName) ?>"
                                data-member-plan="<?= Format::e($m->planType->value) ?>"
                            >Renew</button>
                            <form method="post" action="<?= Format::e($action) ?>">
                                <input type="hidden" name="csrf_token" value="<?= Format::e($csrf) ?>">
                                <input type="hidden" name="action" value="checkin">
                                <input type="hidden" name="query" value="<?= Format::e($m->memberCode) ?>">
                                <button type="submit" class="btn <?= $needsRenewal ? 'btn-secondary' : 'btn-primary' ?>">Check in</button>
                            </form>
                        </div>
                    </section>

                    <section class="drawer-section">
                        <h3 class="drawer-h">Contact</h3>
                        <dl class="drawer-contact">
                            <div><dt>Mobile</dt><dd class="tabular"><?= $m->phone !== '' ? Format::e($m->phone) : '<span class="member-sub">Not set</span>' ?></dd></div>
                            <div><dt>Email</dt><dd><?= $m->email !== '' ? Format::e($m->email) : '<span class="member-sub">Not set</span>' ?></dd></div>
                            <div><dt>Messenger</dt><dd><?= $m->messengerPsid !== '' ? Format::e($m->messengerPsid) : '<span class="member-sub">Not set</span>' ?></dd></div>
                            <?php if ($m->notes !== ''): ?>
                                <div><dt>Notes</dt><dd><?= Format::e($m->notes) ?></dd></div>
                            <?php endif; ?>
                        </dl>
                        <div class="row-actions">
                            <?php foreach (Channel::cases() as $ch): ?>
                                <?php if ($m->recipientFor($ch) !== ''): ?>
                                    <form method="post" action="<?= Format::e($action) ?>">
                                        <input type="hidden" name="csrf_token" value="<?= Format::e($csrf) ?>">
                                        <input type="hidden" name="action" value="send_manual_reminder">
                                        <input type="hidden" name="member_id" value="<?= $m->id ?>">
                                        <input type="hidden" name="trigger_type" value="<?= Format::e($trigger) ?>">
                                        <input type="hidden" name="channel" value="<?= Format::e($ch->value) ?>">
                                        <button type="submit" class="btn btn-secondary btn-sm">Remind by <?= Format::e($ch->label()) ?></button>
                                    </form>
                                <?php endif; ?>
                            <?php endforeach; ?>
                        </div>
                    </section>

                    <section class="drawer-section">
                        <h3 class="drawer-h">Payments</h3>
                        <?php if ($inspected['memberships'] === []): ?>
                            <p class="member-sub">No payments yet.</p>
                        <?php else: ?>
                            <ul class="drawer-list">
                                <?php foreach ($inspected['memberships'] as $ms): ?>
                                    <li class="drawer-item">
                                        <div class="drawer-item-main">
                                            <span class="drawer-item-title"><?= (int) $ms['is_renewal'] === 1 ? 'Renewal' : 'New member' ?>, <?= Format::e(strtolower((string) $ms['plan_type'])) ?></span>
                                            <span class="member-sub tabular"><?= Format::e(Format::dateShort((string) $ms['starts_on'])) ?> to <?= Format::e(Format::dateShort((string) $ms['expires_on'])) ?></span>
                                            <span class="member-sub tabular"><?= Format::e((string) $ms['payment_method']) ?><?= (string) $ms['reference_no'] !== '' ? ', ref ' . Format::e((string) $ms['reference_no']) : '' ?></span>
                                        </div>
                                        <span class="drawer-amount tabular"><?= Format::peso((int) $ms['amount_php']) ?></span>
                                    </li>
                                <?php endforeach; ?>
                            </ul>
                        <?php endif; ?>
                    </section>

                    <section class="drawer-section">
                        <h3 class="drawer-h">Visits <span class="member-sub tabular"><?= Format::e(Format::plural($m->totalCheckins, 'visit')) ?> total</span></h3>
                        <?php if ($inspected['attendance'] === []): ?>
                            <p class="member-sub">No visits yet.</p>
                        <?php else: ?>
                            <ul class="drawer-list">
                                <?php foreach (array_slice($inspected['attendance'], 0, 8) as $att): ?>
                                    <li class="drawer-item">
                                        <span class="tabular"><?= Format::e((new DateTimeImmutable((string) $att['checked_in_at']))->format('M j, Y g:i A')) ?></span>
                                        <span class="member-sub"><?= Format::e(ucfirst((string) $att['source'])) ?></span>
                                    </li>
                                <?php endforeach; ?>
                            </ul>
                        <?php endif; ?>
                    </section>

                    <section class="drawer-section">
                        <h3 class="drawer-h">Reminders sent</h3>
                        <?php if ($inspected['notifications'] === []): ?>
                            <p class="member-sub">None yet.</p>
                        <?php else: ?>
                            <ul class="drawer-list">
                                <?php foreach ($inspected['notifications'] as $nt): ?>
                                    <li class="drawer-item drawer-item-stack">
                                        <div class="drawer-item-top">
                                            <span class="drawer-item-title"><?= Format::e((string) (Channel::tryFrom((string) $nt['channel'])?->label() ?? strtoupper((string) $nt['channel']))) ?></span>
                                            <span class="member-sub tabular"><?= Format::e((new DateTimeImmutable((string) $nt['dispatched_at']))->format('M j, g:i A')) ?></span>
                                        </div>
                                        <p class="drawer-msg"><?= Format::e((string) $nt['rendered_message']) ?></p>
                                    </li>
                                <?php endforeach; ?>
                            </ul>
                        <?php endif; ?>
                    </section>
                </div>
            <?php endif; ?>
        </aside>
        <?php
    }
}
