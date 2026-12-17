<?php

declare(strict_types=1);

require_once dirname(__DIR__) . '/bootstrap.php';

use App\Database;
use App\GymRepository;
use App\NotificationDispatcher;
use App\ReminderEngine;

$pdo = Database::connection();
$repo = new GymRepository($pdo);
$engine = new ReminderEngine($pdo, $repo, new NotificationDispatcher());
$summary = $engine->runAutomated(new DateTimeImmutable());

fwrite(STDOUT, json_encode($summary, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES) . PHP_EOL);
