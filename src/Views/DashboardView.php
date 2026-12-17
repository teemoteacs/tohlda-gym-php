<?php

declare(strict_types=1);

namespace App\Views;

final class DashboardView
{
    public static function render(array $ctx): string
    {
        ob_start();
        Layout::open($ctx);
        match ((string) $ctx['tab']) {
            'members' => MembersView::render($ctx),
            'attendance' => AttendanceView::render($ctx),
            'reminders' => RemindersView::render($ctx),
            default => OverviewView::render($ctx),
        };
        Layout::close($ctx);
        return (string) ob_get_clean();
    }
}
