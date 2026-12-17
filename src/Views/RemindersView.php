<?php

declare(strict_types=1);

namespace App\Views;

use App\Domain\Channel;
use App\Domain\TriggerType;
use DateTimeImmutable;

final class RemindersView
{
    public static function render(array $ctx): void
    {
        $csrf = (string) $ctx['csrf'];
        $templates = $ctx['templates'];
        $dispatches = $ctx['dispatches'];
        $channels = [
            'SMS' => app_env('SEMAPHORE_API_KEY') !== '',
            'Email' => app_env('RESEND_API_KEY') !== '',
            'Messenger' => app_env('META_PAGE_ACCESS_TOKEN') !== '',
        ];
        $liveCount = count(array_filter($channels));
        $tokens = ['{{Name}}', '{{GymName}}', '{{PlanType}}', '{{ExpiryDate}}', '{{DaysLeft}}', '{{DaysSinceVisit}}', '{{MemberCode}}'];
        $statusText = [
            'sent_live' => ['Sent', 'badge-emerald'],
            'queued_outbox' => ['Not sent, preview only', 'badge-amber'],
            'skipped_missing_contact' => ['Skipped, no contact info', 'badge-orange'],
            'failed' => ['Failed to send', 'badge-rose'],
        ];
        if ($liveCount === count($channels)) {
            $modeTitle = 'Reminders go out to members';
            $modeDesc = 'Text, email and Messenger are connected. Running the check sends real messages.';
            $modeClass = 'rem-mode-live';
        } elseif ($liveCount > 0) {
            $modeTitle = 'Some reminders go out to members';
            $modeDesc = 'Only the connected channels below send real messages. The rest are saved here as previews.';
            $modeClass = 'rem-mode-partial';
        } else {
            $modeTitle = 'Preview mode, nothing is sent';
            $modeDesc = 'No channel is connected yet. Running the check writes the messages to the log below so you can read them, but members get nothing.';
            $modeClass = 'rem-mode-preview';
        }
        ?>
        <section class="card rem-status <?= $modeClass ?>">
            <div class="rem-status-main">
                <h2 class="section-title"><?= Format::e($modeTitle) ?></h2>
                <p class="section-desc"><?= Format::e($modeDesc) ?></p>
                <ul class="rem-channels">
                    <?php foreach ($channels as $name => $live): ?>
                        <li>
                            <span class="badge <?= $live ? 'badge-emerald' : 'badge-amber' ?>"><?= Format::e($name) ?></span>
                            <span class="rem-channel-state"><?= $live ? 'Sending' : 'Preview only' ?></span>
                        </li>
                    <?php endforeach; ?>
                </ul>
            </div>
            <form method="post" action="index.php?tab=reminders" class="rem-run">
                <input type="hidden" name="csrf_token" value="<?= Format::e($csrf) ?>">
                <input type="hidden" name="action" value="run_reminders">
                <button type="submit" class="btn btn-primary">Check and send reminders</button>
                <p class="rem-run-hint">Finds members expiring in 7 days, 3 days or today, and members away 30+ days. Nobody gets the same reminder twice.</p>
            </form>
        </section>

        <section class="card">
            <div class="section-head">
                <div>
                    <h2 class="section-title">Reminder log</h2>
                    <p class="section-desc">Newest first</p>
                </div>
            </div>

            <?php if ($dispatches === []): ?>
                <div class="empty-state">No reminders yet. Run the check to see who needs one.</div>
            <?php else: ?>
                <div class="table-wrap">
                    <table class="data-table rem-log">
                        <thead>
                            <tr>
                                <th>When</th>
                                <th>Member</th>
                                <th>Reason</th>
                                <th>Sent by</th>
                                <th>Message</th>
                                <th>Result</th>
                            </tr>
                        </thead>
                        <tbody>
                            <?php foreach ($dispatches as $d): ?>
                                <?php
                                $trigEnum = TriggerType::tryFrom((string) $d['trigger_type']);
                                $chanEnum = Channel::tryFrom((string) $d['channel']);
                                $status = $statusText[(string) $d['delivery_status']] ?? ['Unknown', 'badge-amber'];
                                ?>
                                <tr>
                                    <td class="tabular rem-when">
                                        <?= Format::e((new DateTimeImmutable((string) $d['dispatched_at']))->format('M j, g:i A')) ?>
                                    </td>
                                    <td class="rem-text">
                                        <span class="member-name"><?= Format::e((string) $d['full_name']) ?></span>
                                    </td>
                                    <td class="rem-text"><?= Format::e($trigEnum ? $trigEnum->label() : 'Reminder') ?></td>
                                    <td class="rem-text">
                                        <?= Format::e($chanEnum ? $chanEnum->label() : 'Message') ?>
                                        <div class="member-sub tabular"><?= Format::e((string) $d['recipient']) ?></div>
                                    </td>
                                    <td class="rem-text rem-msg"><?= Format::e((string) $d['rendered_message']) ?></td>
                                    <td>
                                        <span class="badge <?= $status[1] ?>"><?= Format::e($status[0]) ?></span>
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
                    <h2 class="section-title">Message wording</h2>
                    <p class="section-desc">Open one to change what members receive</p>
                </div>
            </div>
            <div class="rem-templates">
                <?php foreach ($templates as $typeKey => $tpl): ?>
                    <?php
                    $textareaId = 'tpl-body-' . $typeKey;
                    $enabled = (int) $tpl['is_enabled'] === 1;
                    ?>
                    <details class="rem-tpl">
                        <summary>
                            <span class="rem-tpl-name"><?= Format::e((string) $tpl['label']) ?></span>
                            <span class="badge <?= $enabled ? 'badge-emerald' : 'badge-amber' ?>"><?= $enabled ? 'On' : 'Off' ?></span>
                        </summary>
                        <form method="post" action="index.php?tab=reminders" class="rem-tpl-form">
                            <input type="hidden" name="csrf_token" value="<?= Format::e($csrf) ?>">
                            <input type="hidden" name="action" value="save_template">
                            <input type="hidden" name="trigger_type" value="<?= Format::e($typeKey) ?>">

                            <label class="rem-toggle">
                                <input type="checkbox" name="is_enabled" value="1" <?= $enabled ? 'checked' : '' ?>>
                                Send this reminder
                            </label>

                            <div class="field">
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
                                <label for="<?= Format::e($textareaId) ?>">Message</label>
                                <textarea id="<?= Format::e($textareaId) ?>" name="body_template" rows="5" required><?= Format::e((string) $tpl['body_template']) ?></textarea>
                                <p class="rem-chips-label">Tap to add member details</p>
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

                            <div class="rem-tpl-actions">
                                <button type="submit" class="btn btn-secondary btn-sm">Save wording</button>
                            </div>
                        </form>
                    </details>
                <?php endforeach; ?>
            </div>
        </section>

        <p class="rem-footnote">To send reminders every day, ask your developer to schedule <code>php bin/run-reminders.php</code>.</p>
        <?php
    }
}
