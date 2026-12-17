<?php

declare(strict_types=1);

namespace App;

use PDO;

final class Database
{
    private static ?PDO $pdo = null;

    public static function connection(?string $overrideDsn = null): PDO
    {
        if (self::$pdo !== null && $overrideDsn === null) {
            return self::$pdo;
        }

        $dsn = $overrideDsn ?? app_env('DB_DSN', 'sqlite:' . BASE_PATH . '/storage/gymflow.sqlite');
        if (str_starts_with($dsn, 'sqlite:') && !str_starts_with($dsn, 'sqlite::memory:')) {
            $relPath = substr($dsn, strlen('sqlite:'));
            if (!str_starts_with($relPath, '/') && !preg_match('/^[A-Za-z]:[\\\\\/]/', $relPath)) {
                $absPath = BASE_PATH . '/' . ltrim($relPath, '/\\');
                $dsn = 'sqlite:' . $absPath;
            } else {
                $absPath = $relPath;
            }
            $dir = dirname($absPath);
            if (!is_dir($dir)) {
                mkdir($dir, 0775, true);
            }
        }

        $pdo = new PDO(
            $dsn,
            app_env('DB_USER', ''),
            app_env('DB_PASS', ''),
            [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
            ]
        );

        $driver = (string) $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        if ($driver === 'sqlite') {
            $pdo->exec('PRAGMA foreign_keys = ON;');
            $pdo->exec('PRAGMA busy_timeout = 5000;');
            $schema = (string) file_get_contents(BASE_PATH . '/database/schema.sqlite.sql');
            $pdo->exec($schema);
        } elseif ($driver === 'mysql') {
            $schema = (string) file_get_contents(BASE_PATH . '/database/schema.mysql.sql');
            foreach (array_filter(array_map('trim', explode(';', $schema))) as $stmt) {
                $pdo->exec($stmt);
            }
        }

        if ($overrideDsn === null) {
            self::$pdo = $pdo;
        }

        return $pdo;
    }

    public static function isSqlite(PDO $pdo): bool
    {
        return (string) $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
    }
}
