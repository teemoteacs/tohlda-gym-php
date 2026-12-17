<?php

declare(strict_types=1);

namespace App\Views;

use DateTimeImmutable;

final class Format
{
    public static function e(string|int|float|null $value): string
    {
        return htmlspecialchars((string) ($value ?? ''), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    }

    public static function peso(int $amount): string
    {
        return '₱' . number_format($amount, 0, '.', ',');
    }

    public static function plural(int $count, string $singular, ?string $plural = null): string
    {
        $word = $count === 1 ? $singular : ($plural ?? $singular . 's');
        return number_format($count) . ' ' . $word;
    }

    public static function dateShort(?string $dateStr): string
    {
        if ($dateStr === null || $dateStr === '') {
            return 'Never';
        }
        return (new DateTimeImmutable($dateStr))->format('M j, Y');
    }

    public static function smartVisit(?string $dateTimeStr, DateTimeImmutable $now): string
    {
        if ($dateTimeStr === null || $dateTimeStr === '') {
            return 'No visits yet';
        }
        $dt = new DateTimeImmutable($dateTimeStr);
        $days = (int) $dt->setTime(0, 0, 0)->diff($now->setTime(0, 0, 0))->format('%r%a');
        if ($days <= 0) {
            return 'Today, ' . $dt->format('g:i A');
        }
        if ($days === 1) {
            return 'Yesterday, ' . $dt->format('g:i A');
        }
        if ($days <= 6) {
            return $days . ' days ago';
        }
        return $dt->format('M j, Y');
    }

    public static function daysBadgeText(int $daysRemaining): string
    {
        if ($daysRemaining < 0) {
            $over = abs($daysRemaining);
            return 'Expired ' . ($over === 1 ? '1 day ago' : $over . 'd ago');
        }
        if ($daysRemaining === 0) {
            return 'Expires today';
        }
        return $daysRemaining === 1 ? '1 day left' : $daysRemaining . ' days left';
    }
}
