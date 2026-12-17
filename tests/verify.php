<?php

declare(strict_types=1);

require_once dirname(__DIR__) . '/bootstrap.php';

use App\Database;
use App\Domain\Channel;
use App\Domain\MembershipState;
use App\Domain\PlanType;
use App\Domain\TriggerType;
use App\GymRepository;
use App\NotificationDispatcher;
use App\ReminderEngine;
use App\Seeder;

$failures = [];

$assert = static function (bool $condition, string $label) use (&$failures): void {
    if (!$condition) {
        $failures[] = $label;
        fwrite(STDERR, "[FAIL] {$label}\n");
    } else {
        fwrite(STDOUT, "[PASS] {$label}\n");
    }
};

$pdo = Database::connection('sqlite::memory:');
$now = new DateTimeImmutable('2026-12-17 10:30:00');
Seeder::resetAndSeed($pdo, $now);

$repo = new GymRepository($pdo);
$metrics = $repo->dashboardMetrics($now);

$assert($metrics['counts']['total'] === 10, 'Seeds 10 gym members across all required lifecycle states');
$assert($metrics['counts']['active_valid'] === 8, 'Counts valid active memberships accurately');
$assert($metrics['counts']['expiring_window'] === 3, 'Detects 7-day, 3-day, and today expiring memberships');
$assert($metrics['counts']['expires_today'] === 1, 'Isolates memberships expiring today');
$assert($metrics['counts']['expired_unrenewed'] === 2, 'Lists expired members who have not renewed');
$assert($metrics['counts']['inactive_30d'] === 2, 'Detects members absent for 30 or more days');
$assert($metrics['counts']['returning_members'] === 1, 'Tracks returning renewed members separately from first-time registrations');
$assert($metrics['sales']['daily'] === 15500, 'Computes daily membership sales (14000 annual + 1500 monthly)');
$assert($metrics['sales']['weekly'] === 17000, 'Computes rolling 7-day weekly membership sales');
$assert($metrics['attendance']['today_total'] === 6, 'Aggregates daily check-in attendance traffic');

$dispatchesAfterSeed = $repo->recentDispatches(20);
$assert(count($dispatchesAfterSeed) === 5, 'Dispatches 7d, 3d, 0d expiry and 30d inactive notifications on initial run');

$channelsUsed = array_unique(array_column($dispatchesAfterSeed, 'channel'));
sort($channelsUsed);
$assert($channelsUsed === ['email', 'messenger', 'sms'], 'Routes templates across SMS, Email, and Messenger per member preference');

$engine = new ReminderEngine($pdo, $repo, new NotificationDispatcher());
$secondRun = $engine->runAutomated($now);
$assert($secondRun['dispatched'] === 0 && $secondRun['skipped_already_sent'] === 5, 'Second reminder run on the same day is idempotent with zero duplicate sends');

$angelaCheckin = $repo->recordCheckin('Angela Reyes', $now);
$assert($angelaCheckin['duplicate'] === false, 'Records front-desk check-in by member name');
$assert($angelaCheckin['member']->isInactive30Days === false, 'Check-in immediately clears 30-day inactive status');

$duplicateTap = $repo->recordCheckin('Angela Reyes', $now->modify('+2 minutes'));
$assert($duplicateTap['duplicate'] === true, 'Blocks accidental duplicate check-in within 10 minutes');

$jerome = null;
foreach ($repo->allSnapshots($now) as $snap) {
    if ($snap->fullName === 'Jerome Bautista') {
        $jerome = $snap;
        break;
    }
}
$assert($jerome !== null && $jerome->state === MembershipState::Expired, 'Locates expired unrenewed member Jerome Bautista');
$newExpiry = $repo->renewMembership($jerome->id, PlanType::Monthly, 1500, 'GCash', 'GC-RENEW-1', $now, $now);
$assert($newExpiry === '2027-01-17', 'Renewing an expired member starts the new cycle from today');

$jeromeAfter = $repo->findSnapshot($jerome->id, $now);
$assert($jeromeAfter !== null && $jeromeAfter->state === MembershipState::Active && $jeromeAfter->isReturning === true, 'Renewal transitions member to Active and Returning cohort');

$css = implode("\n", array_map(
    static fn (string $path): string => (string) file_get_contents($path),
    [BASE_PATH . '/public/assets/app.css', ...(glob(BASE_PATH . '/public/assets/css/*.css') ?: [])]
));
$assert(!str_contains($css, 'transition: all'), 'CSS avoids transition: all');
$assert(!preg_match('/\bease-in\b(?!-out)/', $css), 'CSS avoids sluggish ease-in curves');
$assert(!str_contains($css, 'scale(0)'), 'CSS avoids scale(0) entry animations');
$assert(str_contains($css, 'tabular-nums'), 'CSS enforces tabular numerals on counters and currency');
$assert(str_contains($css, '@media (hover: hover) and (pointer: fine)'), 'CSS gates hover states for touch ergonomics');

$commentTokens = 0;
$iterator = new RecursiveIteratorIterator(new RecursiveDirectoryIterator(BASE_PATH));
foreach ($iterator as $file) {
    if ($file->isFile() && $file->getExtension() === 'php') {
        $tokens = token_get_all((string) file_get_contents($file->getPathname()));
        foreach ($tokens as $tok) {
            if (is_array($tok) && ($tok[0] === T_COMMENT || $tok[0] === T_DOC_COMMENT)) {
                $commentTokens++;
            }
        }
    }
}
$assert($commentTokens === 0, 'PHP source files contain zero inline or docblock comments');

if ($failures !== []) {
    fwrite(STDERR, sprintf("\nVerification failed with %d error(s).\n", count($failures)));
    exit(1);
}

fwrite(STDOUT, "\nAll domain, idempotency, attendance, billing, and UI checks passed.\n");
