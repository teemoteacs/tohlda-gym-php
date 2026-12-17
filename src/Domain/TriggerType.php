<?php

declare(strict_types=1);

namespace App\Domain;

enum TriggerType: string
{
    case Expiry7Days = 'expiry_7d';
    case Expiry3Days = 'expiry_3d';
    case ExpiryToday = 'expiry_0d';
    case Inactive30Days = 'inactive_30d';

    public function label(): string
    {
        return match ($this) {
            self::Expiry7Days => '7 days before expiration',
            self::Expiry3Days => '3 days before expiration',
            self::ExpiryToday => 'Actual expiration date',
            self::Inactive30Days => '30-day inactive friendly reminder',
        };
    }

    public function defaultSubject(): string
    {
        return match ($this) {
            self::Expiry7Days => '7 days left on your {{GymName}} membership',
            self::Expiry3Days => '3 days left before your {{GymName}} membership expires',
            self::ExpiryToday => 'Your {{GymName}} membership expires today',
            self::Inactive30Days => 'We miss seeing you at {{GymName}}',
        };
    }

    public function defaultBody(): string
    {
        return match ($this) {
            self::Expiry7Days => 'Hi {{Name}}! Friendly reminder from {{GymName}}: mag-e-expire na ang iyong {{PlanType}} membership sa {{ExpiryDate}} (7 days left). Dumaan lang sa front desk anytime para tuloy-tuloy ang workout mo!',
            self::Expiry3Days => 'Hi {{Name}}! 3 days na lang bago mag-expire ang iyong {{PlanType}} membership sa {{GymName}} ({{ExpiryDate}}). Mag-renew nang maaga para walang putol ang fitness streak mo!',
            self::ExpiryToday => 'Hi {{Name}}, ngayong araw ({{ExpiryDate}}) ang expiration ng iyong {{PlanType}} membership sa {{GymName}}. Reply lang sa message na ito o bumisita sa front desk para mag-renew. See you sa gym!',
            self::Inactive30Days => 'Hi {{Name}}! Napansin naming {{DaysSinceVisit}} days ka nang hindi nakakapag-workout sa {{GymName}}. Nandito lang ang team para tulungan kang bumalik sa fitness journey mo. Tara, workout tayo this week!',
        };
    }
}
