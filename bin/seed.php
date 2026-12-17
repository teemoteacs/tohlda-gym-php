<?php

declare(strict_types=1);

require_once dirname(__DIR__) . '/bootstrap.php';

use App\Database;
use App\Seeder;

$pdo = Database::connection();
$now = new DateTimeImmutable();
Seeder::resetAndSeed($pdo, $now);

fwrite(STDOUT, "Seeded sample gym members, attendance traffic, payment ledger, and initial reminders.\n");
