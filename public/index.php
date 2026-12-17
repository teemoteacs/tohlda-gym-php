<?php

declare(strict_types=1);

require_once dirname(__DIR__) . '/bootstrap.php';

use App\Database;
use App\Domain\Channel;
use App\Domain\PlanType;
use App\Domain\TriggerType;
use App\GymRepository;
use App\NotificationDispatcher;
use App\ReminderEngine;
use App\Seeder;
use App\Views\DashboardView;
use App\Views\Format;

if (session_status() !== PHP_SESSION_ACTIVE) {
    session_start();
}

if (empty($_SESSION['csrf_token']) || !is_string($_SESSION['csrf_token'])) {
    $_SESSION['csrf_token'] = bin2hex(random_bytes(24));
}
$csrf = $_SESSION['csrf_token'];

$pdo = Database::connection();
$now = new DateTimeImmutable();
Seeder::seedIfEmpty($pdo, $now);

$repo = new GymRepository($pdo);
$dispatcher = new NotificationDispatcher();
$reminderEngine = new ReminderEngine($pdo, $repo, $dispatcher);

$allowedTabs = ['overview', 'members', 'attendance', 'reminders'];
$tab = isset($_GET['tab']) && in_array($_GET['tab'], $allowedTabs, true)
    ? (string) $_GET['tab']
    : 'overview';

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    $postedCsrf = (string) ($_POST['csrf_token'] ?? '');
    if (!hash_equals($csrf, $postedCsrf)) {
        http_response_code(403);
        exit('Invalid CSRF token.');
    }

    $action = (string) ($_POST['action'] ?? '');
    $redirectUrl = 'index.php?tab=' . rawurlencode($tab);
    if (isset($_GET['filter']) && is_string($_GET['filter'])) {
        $redirectUrl .= '&filter=' . rawurlencode($_GET['filter']);
    }
    if (isset($_GET['q']) && is_string($_GET['q']) && $_GET['q'] !== '') {
        $redirectUrl .= '&q=' . rawurlencode($_GET['q']);
    }
    if (isset($_GET['inspect']) && ctype_digit((string) $_GET['inspect'])) {
        $redirectUrl .= '&inspect=' . (int) $_GET['inspect'];
    }

    try {
        switch ($action) {
            case 'checkin':
                $result = $repo->recordCheckin((string) ($_POST['query'] ?? ''), $now, 'desk');
                $member = $result['member'];
                if ($result['duplicate']) {
                    $_SESSION['flash'] = [
                        'type' => 'info',
                        'message' => "{$member->fullName} ({$member->memberCode}) already checked in less than 10 minutes ago.",
                        'member_id' => $member->id,
                    ];
                } else {
                    $warning = !$member->state->isCurrentlyValid()
                        ? '. Membership expired, renew before they train.'
                        : '. ' . Format::daysBadgeText($member->daysRemaining) . '.';
                    $_SESSION['flash'] = [
                        'type' => !$member->state->isCurrentlyValid() ? 'error' : 'success',
                        'message' => "{$member->fullName} checked in{$warning}",
                        'member_id' => $member->id,
                    ];
                }
                break;

            case 'register_member':
                $plan = PlanType::tryFrom((string) ($_POST['plan_type'] ?? 'monthly')) ?? PlanType::Monthly;
                $channel = Channel::tryFrom((string) ($_POST['preferred_channel'] ?? 'sms')) ?? Channel::Sms;
                $startsRaw = (string) ($_POST['starts_on'] ?? $now->format('Y-m-d'));
                $startsOn = new DateTimeImmutable($startsRaw);
                $newId = $repo->registerMember(
                    fullName: (string) ($_POST['full_name'] ?? ''),
                    phone: (string) ($_POST['phone'] ?? ''),
                    email: (string) ($_POST['email'] ?? ''),
                    messengerPsid: (string) ($_POST['messenger_psid'] ?? ''),
                    preferredChannel: $channel,
                    planType: $plan,
                    amountPhp: (int) ($_POST['amount_php'] ?? $plan->defaultPricePhp()),
                    paymentMethod: (string) ($_POST['payment_method'] ?? 'Cash'),
                    referenceNo: (string) ($_POST['reference_no'] ?? ''),
                    startsOn: $startsOn,
                    notes: (string) ($_POST['notes'] ?? ''),
                    paidAt: $now
                );
                $created = $repo->findSnapshot($newId, $now);
                $_SESSION['flash'] = [
                    'type' => 'success',
                    'message' => "{$created?->fullName} ({$created?->memberCode}) added on the {$plan->label()} plan.",
                ];
                $redirectUrl = 'index.php?tab=members&inspect=' . $newId;
                break;

            case 'renew_membership':
                $memberId = (int) ($_POST['member_id'] ?? 0);
                $plan = PlanType::tryFrom((string) ($_POST['plan_type'] ?? 'monthly')) ?? PlanType::Monthly;
                $newExpiry = $repo->renewMembership(
                    memberId: $memberId,
                    planType: $plan,
                    amountPhp: (int) ($_POST['amount_php'] ?? $plan->defaultPricePhp()),
                    paymentMethod: (string) ($_POST['payment_method'] ?? 'Cash'),
                    referenceNo: (string) ($_POST['reference_no'] ?? ''),
                    today: $now,
                    paidAt: $now
                );
                $renewed = $repo->findSnapshot($memberId, $now);
                $_SESSION['flash'] = [
                    'type' => 'success',
                    'message' => "{$renewed?->fullName} renewed until " . Format::dateShort($newExpiry) . '.',
                ];
                break;

            case 'run_reminders':
                $summary = $reminderEngine->runAutomated($now);
                $_SESSION['flash'] = [
                    'type' => 'success',
                    'message' => "Checked {$summary['evaluated_members']} members. {$summary['dispatched']} reminders added to the log, {$summary['skipped_already_sent']} skipped because they already got one today.",
                ];
                $redirectUrl = 'index.php?tab=reminders';
                break;

            case 'send_manual_reminder':
                $memberId = (int) ($_POST['member_id'] ?? 0);
                $trigger = TriggerType::tryFrom((string) ($_POST['trigger_type'] ?? '')) ?? TriggerType::Expiry7Days;
                $channel = Channel::tryFrom((string) ($_POST['channel'] ?? 'sms')) ?? Channel::Sms;
                $target = $repo->findSnapshot($memberId, $now);
                if ($target === null) {
                    throw new InvalidArgumentException('Member not found.');
                }
                $ok = $reminderEngine->sendManual($target, $trigger, $channel, $now);
                $_SESSION['flash'] = [
                    'type' => $ok ? 'success' : 'error',
                    'message' => $ok
                        ? (app_env(match ($channel) { Channel::Sms => 'SEMAPHORE_API_KEY', Channel::Email => 'RESEND_API_KEY', Channel::Messenger => 'META_PAGE_ACCESS_TOKEN' }) !== ''
                            ? "Sent {$channel->label()} reminder to {$target->fullName}."
                            : "{$channel->label()} reminder saved as a preview for {$target->fullName}. Nothing was sent.")
                        : "Could not send {$channel->label()} reminder to {$target->fullName}. No contact on file for that channel.",
                ];
                break;

            case 'save_template':
                $trigger = TriggerType::from((string) ($_POST['trigger_type'] ?? ''));
                $repo->updateTemplate(
                    trigger: $trigger,
                    subject: (string) ($_POST['subject'] ?? ''),
                    bodyTemplate: (string) ($_POST['body_template'] ?? ''),
                    isEnabled: isset($_POST['is_enabled'])
                );
                $_SESSION['flash'] = [
                    'type' => 'success',
                    'message' => "Message saved.",
                ];
                $redirectUrl = 'index.php?tab=reminders';
                break;
        }
    } catch (\Throwable $e) {
        $_SESSION['flash'] = [
            'type' => 'error',
            'message' => $e->getMessage(),
        ];
    }

    header('Location: ' . $redirectUrl);
    exit;
}

$flash = $_SESSION['flash'] ?? null;
unset($_SESSION['flash']);

$inspectId = isset($_GET['inspect']) && ctype_digit((string) $_GET['inspect'])
    ? (int) $_GET['inspect']
    : 0;
$inspected = $inspectId > 0 ? $repo->memberDetail($inspectId, $now) : null;

$metrics = $repo->dashboardMetrics($now);

echo DashboardView::render([
    'gymName' => app_env('GYM_NAME', 'Tohlda Gym'),
    'now' => $now,
    'tab' => $tab,
    'filter' => isset($_GET['filter']) && is_string($_GET['filter']) ? $_GET['filter'] : 'all',
    'search' => isset($_GET['q']) && is_string($_GET['q']) ? trim($_GET['q']) : '',
    'csrf' => $csrf,
    'flash' => $flash,
    'metrics' => $metrics,
    'todayCheckins' => $repo->todayCheckins($now, 25),
    'recentPayments' => $repo->recentPayments(25),
    'templates' => $repo->templates(),
    'dispatches' => $repo->recentDispatches(30),
    'inspected' => $inspected,
]);
