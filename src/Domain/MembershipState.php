<?php

declare(strict_types=1);

namespace App\Domain;

enum MembershipState: string
{
    case Active = 'active';
    case ExpiringSoon = 'expiring_soon';
    case ExpiresToday = 'expires_today';
    case Expired = 'expired';

    public static function fromDaysRemaining(int $daysRemaining): self
    {
        if ($daysRemaining < 0) {
            return self::Expired;
        }
        if ($daysRemaining === 0) {
            return self::ExpiresToday;
        }
        if ($daysRemaining <= 7) {
            return self::ExpiringSoon;
        }
        return self::Active;
    }

    public function label(): string
    {
        return match ($this) {
            self::Active => 'Active',
            self::ExpiringSoon => 'Expiring soon',
            self::ExpiresToday => 'Expires today',
            self::Expired => 'Expired',
        };
    }

    public function badgeTone(): string
    {
        return match ($this) {
            self::Active => 'emerald',
            self::ExpiringSoon => 'amber',
            self::ExpiresToday => 'orange',
            self::Expired => 'rose',
        };
    }

    public function isCurrentlyValid(): bool
    {
        return $this !== self::Expired;
    }

    public function isDueForRenewal(): bool
    {
        return $this !== self::Active;
    }
}
