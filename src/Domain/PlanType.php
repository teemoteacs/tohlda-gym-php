<?php

declare(strict_types=1);

namespace App\Domain;

use DateTimeImmutable;

enum PlanType: string
{
    case Monthly = 'monthly';
    case Annual = 'annual';

    public function label(): string
    {
        return match ($this) {
            self::Monthly => 'Monthly',
            self::Annual => 'Annual',
        };
    }

    public function defaultPricePhp(): int
    {
        return match ($this) {
            self::Monthly => (int) app_env('MONTHLY_PRICE_PHP', '1500'),
            self::Annual => (int) app_env('ANNUAL_PRICE_PHP', '14000'),
        };
    }

    public function computeExpiry(DateTimeImmutable $startsOn): DateTimeImmutable
    {
        return match ($this) {
            self::Monthly => $startsOn->modify('+1 month'),
            self::Annual => $startsOn->modify('+1 year'),
        };
    }
}
