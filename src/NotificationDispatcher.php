<?php

declare(strict_types=1);

namespace App;

use App\Domain\Channel;

final class NotificationDispatcher
{
    public function send(Channel $channel, string $recipient, string $subject, string $body): array
    {
        if (trim($recipient) === '') {
            return [
                'status' => 'skipped_missing_contact',
                'note' => 'Member has no contact configured for ' . $channel->label(),
            ];
        }

        return match ($channel) {
            Channel::Sms => $this->sendSemaphoreSms($recipient, $body),
            Channel::Email => $this->sendResendEmail($recipient, $subject, $body),
            Channel::Messenger => $this->sendMetaMessenger($recipient, $body),
        };
    }

    private function sendSemaphoreSms(string $phone, string $body): array
    {
        $apiKey = app_env('SEMAPHORE_API_KEY');
        if ($apiKey === '') {
            return [
                'status' => 'queued_outbox',
                'note' => 'Outbox preview (set SEMAPHORE_API_KEY for live PH SMS)',
            ];
        }

        $payload = http_build_query([
            'apikey' => $apiKey,
            'number' => $phone,
            'message' => $body,
            'sendername' => app_env('SEMAPHORE_SENDER_NAME', 'IRONPULSE'),
        ]);

        return $this->postHttp(
            'https://api.semaphore.co/api/v4/messages',
            $payload,
            ['Content-Type: application/x-www-form-urlencoded'],
            'Semaphore SMS'
        );
    }

    private function sendResendEmail(string $email, string $subject, string $body): array
    {
        $apiKey = app_env('RESEND_API_KEY');
        if ($apiKey === '') {
            return [
                'status' => 'queued_outbox',
                'note' => 'Outbox preview (set RESEND_API_KEY for live email)',
            ];
        }

        $payload = (string) json_encode([
            'from' => app_env('MAIL_FROM', 'hello@ironpulse.ph'),
            'to' => [$email],
            'subject' => $subject,
            'text' => $body,
        ]);

        return $this->postHttp(
            'https://api.resend.com/emails',
            $payload,
            [
                'Content-Type: application/json',
                'Authorization: Bearer ' . $apiKey,
            ],
            'Resend Email'
        );
    }

    private function sendMetaMessenger(string $psid, string $body): array
    {
        $token = app_env('META_PAGE_ACCESS_TOKEN');
        if ($token === '') {
            return [
                'status' => 'queued_outbox',
                'note' => 'Outbox preview (set META_PAGE_ACCESS_TOKEN for Messenger API)',
            ];
        }

        $payload = (string) json_encode([
            'recipient' => ['id' => $psid],
            'messaging_type' => 'MESSAGE_TAG',
            'tag' => 'ACCOUNT_UPDATE',
            'message' => ['text' => $body],
        ]);

        return $this->postHttp(
            'https://graph.facebook.com/v20.0/me/messages?access_token=' . rawurlencode($token),
            $payload,
            ['Content-Type: application/json'],
            'Meta Messenger'
        );
    }

    private function postHttp(string $url, string $payload, array $headers, string $providerLabel): array
    {
        if (!function_exists('curl_init')) {
            return [
                'status' => 'failed',
                'note' => $providerLabel . ' requires the PHP curl extension',
            ];
        }

        $ch = curl_init($url);
        if ($ch === false) {
            return ['status' => 'failed', 'note' => 'Unable to initialize HTTP client'];
        }

        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $payload,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 10,
        ]);

        $response = curl_exec($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $err = curl_error($ch);
        curl_close($ch);

        if ($response === false || $code < 200 || $code >= 300) {
            return [
                'status' => 'failed',
                'note' => sprintf('%s HTTP %d %s', $providerLabel, $code, $err),
            ];
        }

        return [
            'status' => 'sent_live',
            'note' => sprintf('Delivered via %s (HTTP %d)', $providerLabel, $code),
        ];
    }
}
