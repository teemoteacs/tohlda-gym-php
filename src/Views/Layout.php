<?php

declare(strict_types=1);

namespace App\Views;

final class Layout
{
    private const NAV = [
        'overview' => ['Front desk', 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'],
        'members' => ['Members', 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm13 10v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75'],
        'attendance' => ['Attendance', 'M3 3v18h18M8 17v-5m5 5V7m5 10v-8'],
        'reminders' => ['Reminders', 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9m4.3 13a2 2 0 0 0 3.4 0'],
    ];

    public static function open(array $ctx): void
    {
        $gymName = (string) $ctx['gymName'];
        $tab = (string) $ctx['tab'];
        $csrf = (string) $ctx['csrf'];
        $now = $ctx['now'];
        $counts = $ctx['metrics']['counts'];
        $attention = (int) $counts['expiring_window'] + (int) $counts['expired_unrenewed'] + (int) $counts['inactive_30d'];
        $flash = $ctx['flash'];
        ?>
<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
    <meta name="theme-color" content="#000000">
    <title><?= Format::e(self::NAV[$tab][0]) ?>, <?= Format::e($gymName) ?></title>
    <script>(function(){var d=document.documentElement,t='dark';try{if(localStorage.getItem('tohlda-gym:theme')==='light')t='light';if(!localStorage.getItem('tohlda-gym:intro-seen')){localStorage.setItem('tohlda-gym:intro-seen','1');d.classList.add('intro')}}catch(e){}d.dataset.theme=t;if(t==='light')document.querySelector('meta[name=theme-color]').content='#f4f4f4'})();</script>
    <link rel="preload" href="assets/fonts/geist-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
    <link rel="stylesheet" href="assets/app.css">
    <link rel="stylesheet" href="assets/css/intro.css">
    <link rel="stylesheet" href="assets/css/charts.css">
    <link rel="stylesheet" href="assets/css/overview.css">
    <link rel="stylesheet" href="assets/css/members.css">
    <link rel="stylesheet" href="assets/css/attendance.css">
    <link rel="stylesheet" href="assets/css/reminders.css">
</head>
<body>
<div class="intro-stage" aria-hidden="true"><?php Logo::render('intro-logo', true); ?></div>
<a class="skip-link" href="#main">Skip to content</a>
<div class="app">
<aside class="sidebar">
    <a class="brand" href="index.php?tab=overview" aria-label="<?= Format::e($gymName) ?>, front desk"><?php Logo::render('brand-logo'); ?></a>
    <nav class="nav" aria-label="Primary">
        <?php foreach (self::NAV as $key => [$label, $icon]): ?>
            <a href="index.php?tab=<?= $key ?>" class="nav-link<?= $tab === $key ? ' is-active' : '' ?>"<?= $tab === $key ? ' aria-current="page"' : '' ?>>
                <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="<?= $icon ?>"/></svg>
                <span><?= Format::e($label) ?></span>
                <?php if ($key === 'reminders' && $attention > 0): ?><span class="nav-count tabular" title="<?= $attention ?> members need follow-up"><?= $attention ?></span><?php endif; ?>
            </a>
        <?php endforeach; ?>
    </nav>
    <button type="button" class="theme-toggle" data-theme-toggle>
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9z"/></svg>
        <span data-theme-label>Light mode</span>
    </button>
</aside>
<div class="main-col">
<header class="topbar">
    <form method="post" action="index.php?tab=<?= Format::e($tab) ?>" class="checkin-bar">
        <input type="hidden" name="csrf_token" value="<?= Format::e($csrf) ?>">
        <input type="hidden" name="action" value="checkin">
        <label class="visually-hidden" for="quick-checkin-input">Member name or code</label>
        <div class="checkin-input-wrap">
            <input id="quick-checkin-input" type="text" name="query" list="member-list" placeholder="Name or member code" autocomplete="off" autocorrect="off" enterkeyhint="done" required<?= $tab === 'overview' ? ' autofocus' : '' ?>>
            <kbd class="kbd-hint" aria-hidden="true">/</kbd>
        </div>
        <button type="submit" class="btn btn-primary">Check in</button>
    </form>
    <button type="button" class="btn btn-secondary new-member" data-open-modal="modal-register">New member</button>
    <datalist id="member-list">
        <?php foreach ($ctx['metrics']['snapshots'] as $m): ?>
            <option value="<?= Format::e($m->memberCode) ?>"><?= Format::e($m->fullName) ?></option>
        <?php endforeach; ?>
    </datalist>
</header>
<main class="shell" id="main">
    <div class="page-head">
        <h1 class="page-title"><?= Format::e(self::NAV[$tab][0]) ?></h1>
        <p class="page-date tabular"><?= Format::e($now->format('l, F j')) ?></p>
    </div>
    <?php if (is_array($flash) && isset($flash['message'])): ?>
        <?php self::notice($flash, $ctx); ?>
    <?php endif; ?>
        <?php
    }

    public static function close(array $ctx): void
    {
        ?>
</main>
</div>
</div>
<?php Dialogs::render($ctx); ?>
<?php Drawer::render($ctx); ?>
<script src="assets/app.js"></script>
<script src="assets/js/overview.js"></script>
<script src="assets/js/members.js"></script>
<script src="assets/js/reminders.js"></script>
</body>
</html>
        <?php
    }

    private static function notice(array $flash, array $ctx): void
    {
        $type = (string) ($flash['type'] ?? 'success');
        $member = null;
        foreach ($ctx['metrics']['snapshots'] as $snapshot) {
            if ($snapshot->id === (int) ($flash['member_id'] ?? 0)) {
                $member = $snapshot;
                break;
            }
        }
        ?>
        <div class="notice notice-<?= Format::e($type) ?>" role="<?= $type === 'error' ? 'alert' : 'status' ?>">
            <p class="notice-text"><?= Format::e((string) $flash['message']) ?></p>
            <div class="notice-actions">
                <?php if ($member !== null && $member->state->isDueForRenewal()): ?>
                    <button type="button" class="btn btn-primary btn-sm" data-renew-member="<?= $member->id ?>" data-member-name="<?= Format::e($member->fullName) ?>" data-member-plan="<?= Format::e($member->planType->value) ?>">Renew now</button>
                <?php endif; ?>
                <?php if ($member !== null): ?>
                    <a class="btn btn-secondary btn-sm" href="index.php?tab=<?= Format::e((string) $ctx['tab']) ?>&amp;inspect=<?= $member->id ?>">View member</a>
                <?php endif; ?>
                <button type="button" class="btn btn-ghost btn-sm" data-dismiss-notice>Dismiss</button>
            </div>
        </div>
        <?php
    }
}
