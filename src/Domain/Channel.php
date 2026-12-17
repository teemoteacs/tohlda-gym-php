<?php

declare(strict_types=1);

namespace App\Domain;

enum Channel: string
{
    case Sms = 'sms';
    case Email = 'email';
    case Messenger = 'messenger';

    public function label(): string
    {
        return match ($this) {
            self::Sms => 'SMS',
            self::Email => 'Email',
            self::Messenger => 'Messenger',
        };
    }
}
