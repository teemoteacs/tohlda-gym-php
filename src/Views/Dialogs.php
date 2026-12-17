<?php

declare(strict_types=1);

namespace App\Views;

use App\Domain\Channel;
use App\Domain\PlanType;

final class Dialogs
{
    private static function planChoices(string $prefix, int $monthly, int $annual, bool $renew): void
    {
        $plans = [
            ['monthly', 'Monthly', $monthly, $renew ? 'Adds 1 month' : '1 month'],
            ['annual', 'Annual', $annual, $renew ? 'Adds 1 year' : '1 year'],
        ];
        ?>
        <fieldset class="field is-full plan-choice">
            <legend>Plan</legend>
            <div class="plan-options">
                <?php foreach ($plans as $i => [$value, $label, $price, $span]): ?>
                    <label class="plan-option">
                        <input type="radio" name="plan_type" value="<?= $value ?>" data-plan-radio="<?= $prefix ?>" <?= $i === 0 ? 'checked' : '' ?>>
                        <span class="plan-option-name"><?= $label ?></span>
                        <span class="plan-option-price tabular"><?= Format::peso($price) ?></span>
                        <span class="plan-option-span"><?= $span ?></span>
                    </label>
                <?php endforeach; ?>
            </div>
            <select id="<?= $prefix ?>-plan" aria-hidden="true" tabindex="-1" hidden>
                <option value="monthly" data-price="<?= $monthly ?>">Monthly</option>
                <option value="annual" data-price="<?= $annual ?>">Annual</option>
            </select>
        </fieldset>
        <?php
    }

    private static function methods(string $id): void
    {
        ?>
        <select id="<?= $id ?>" name="payment_method">
            <option value="Cash">Cash</option>
            <option value="GCash">GCash</option>
            <option value="Maya">Maya</option>
            <option value="Card">Card</option>
            <option value="Bank Transfer">Bank transfer</option>
        </select>
        <?php
    }

    public static function render(array $ctx): void
    {
        $tab = (string) $ctx['tab'];
        $csrf = (string) $ctx['csrf'];
        $now = $ctx['now'];
        $monthlyDefault = PlanType::Monthly->defaultPricePhp();
        $annualDefault = PlanType::Annual->defaultPricePhp();
        ?>
<dialog id="modal-register" class="modal modal-form" aria-labelledby="register-title">
    <form method="post" action="index.php?tab=<?= Format::e($tab) ?>">
        <input type="hidden" name="csrf_token" value="<?= Format::e($csrf) ?>">
        <input type="hidden" name="action" value="register_member">
        <div class="modal-head">
            <h2 id="register-title" class="modal-title">New member</h2>
            <button type="button" class="btn btn-ghost btn-sm" data-close-modal>Close</button>
        </div>
        <div class="modal-body">
            <div class="form-grid">
                <div class="field is-full">
                    <label for="reg-name">Full name</label>
                    <input id="reg-name" type="text" name="full_name" maxlength="180" autocomplete="off" required autofocus>
                </div>
                <div class="field">
                    <label for="reg-phone">Mobile number</label>
                    <input id="reg-phone" type="tel" name="phone" maxlength="40" inputmode="tel" placeholder="09171234567" autocomplete="off">
                </div>
                <div class="field">
                    <label for="reg-email">Email</label>
                    <input id="reg-email" type="email" name="email" maxlength="190" autocomplete="off">
                </div>
                <?php self::planChoices('reg', $monthlyDefault, $annualDefault, false); ?>
                <div class="field">
                    <label for="reg-amount">Amount paid</label>
                    <input id="reg-amount" class="tabular" type="number" inputmode="numeric" name="amount_php" value="<?= $monthlyDefault ?>" min="0" required>
                </div>
                <div class="field">
                    <label for="reg-method">Paid with</label>
                    <?php self::methods('reg-method'); ?>
                </div>
            </div>

            <details class="more-details">
                <summary>More details</summary>
                <div class="form-grid">
                    <div class="field">
                        <label for="reg-channel">Send reminders by</label>
                        <select id="reg-channel" name="preferred_channel">
                            <?php foreach (Channel::cases() as $ch): ?>
                                <option value="<?= Format::e($ch->value) ?>"><?= Format::e($ch->label()) ?></option>
                            <?php endforeach; ?>
                        </select>
                    </div>
                    <div class="field">
                        <label for="reg-start">Start date</label>
                        <input id="reg-start" class="tabular" type="date" name="starts_on" value="<?= Format::e($now->format('Y-m-d')) ?>" required>
                    </div>
                    <div class="field">
                        <label for="reg-ref">Receipt or reference number</label>
                        <input id="reg-ref" type="text" name="reference_no" maxlength="80" autocomplete="off">
                    </div>
                    <div class="field">
                        <label for="reg-psid">Messenger ID</label>
                        <input id="reg-psid" type="text" name="messenger_psid" maxlength="120" autocomplete="off">
                    </div>
                    <div class="field is-full">
                        <label for="reg-notes">Notes</label>
                        <input id="reg-notes" type="text" name="notes" maxlength="500" placeholder="Goal, locker, anything to remember" autocomplete="off">
                    </div>
                </div>
            </details>
        </div>
        <div class="modal-foot">
            <button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
            <button type="submit" class="btn btn-primary">Save and record payment</button>
        </div>
    </form>
</dialog>

<dialog id="modal-renew" class="modal modal-form" aria-labelledby="renew-title">
    <form method="post" action="index.php?tab=<?= Format::e($tab) ?>">
        <input type="hidden" name="csrf_token" value="<?= Format::e($csrf) ?>">
        <input type="hidden" name="action" value="renew_membership">
        <input type="hidden" id="renew-member-id" name="member_id" value="">
        <div class="modal-head">
            <div class="member-info">
                <h2 id="renew-title" class="modal-title">Renew</h2>
                <div class="member-sub" id="renew-member-label"></div>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" data-close-modal>Close</button>
        </div>
        <div class="modal-body">
            <div class="form-grid">
                <?php self::planChoices('renew', $monthlyDefault, $annualDefault, true); ?>
                <div class="field">
                    <label for="renew-amount">Amount paid</label>
                    <input id="renew-amount" class="tabular" type="number" inputmode="numeric" name="amount_php" value="<?= $monthlyDefault ?>" min="0" required>
                </div>
                <div class="field">
                    <label for="renew-method">Paid with</label>
                    <?php self::methods('renew-method'); ?>
                </div>
                <div class="field is-full">
                    <label for="renew-ref">Receipt or reference number <span class="field-optional">optional</span></label>
                    <input id="renew-ref" type="text" name="reference_no" maxlength="80" autocomplete="off">
                </div>
            </div>
        </div>
        <div class="modal-foot">
            <button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
            <button type="submit" class="btn btn-primary">Confirm renewal</button>
        </div>
    </form>
</dialog>
        <?php
    }
}
