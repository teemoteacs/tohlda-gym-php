<?php

declare(strict_types=1);

namespace App\Views;

use DateTimeImmutable;

final class AttendanceView
{
    public static function render(array $ctx): void
    {
        $metrics = $ctx['metrics'];
        $todayCheckins = $ctx['todayCheckins'];
        $attendance = $metrics['attendance'];
        $todayTotal = (int) $attendance['today_total'];
        $peak = Charts::peakHour($attendance['hourly']);
        $weekTotal = array_sum(array_map(static fn (array $d): int => (int) $d['visits'], $attendance['daily_trend']));
        $shown = count($todayCheckins);
        ?>
        <section class="att-stats" aria-label="Attendance figures">
            <div class="att-stat">
                <span class="att-stat-label">Checked in today</span>
                <span class="att-stat-value"><?= $todayTotal ?></span>
            </div>
            <div class="att-stat">
                <span class="att-stat-label">Busiest hour today</span>
                <span class="att-stat-value"><?= $peak === null ? 'None yet' : Format::e(Charts::hourLong($peak)) ?></span>
                <?php if ($peak !== null): ?>
                    <span class="att-stat-sub"><?= Format::plural((int) $attendance['hourly'][$peak], 'check-in') ?></span>
                <?php endif; ?>
            </div>
            <div class="att-stat">
                <span class="att-stat-label">Last 7 days</span>
                <span class="att-stat-value"><?= $weekTotal ?></span>
            </div>
        </section>

        <section class="card att-arrivals">
            <div class="section-head">
                <div>
                    <h2 class="section-title">Checked in today</h2>
                    <?php if ($shown > 0 && $shown < $todayTotal): ?>
                        <p class="section-desc">Latest <?= $shown ?> of <?= $todayTotal ?></p>
                    <?php endif; ?>
                </div>
            </div>
            <?php if ($todayCheckins === []): ?>
                <div class="empty-state">No one has checked in today. Use the check-in bar at the top.</div>
            <?php else: ?>
                <ol class="att-list">
                    <?php foreach ($todayCheckins as $log): ?>
                        <?php $at = new DateTimeImmutable((string) $log['checked_in_at']); ?>
                        <li class="att-row">
                            <time class="att-time" datetime="<?= Format::e($at->format('c')) ?>"><?= Format::e($at->format('g:i A')) ?></time>
                            <div class="att-who">
                                <span class="member-name"><?= Format::e((string) $log['full_name']) ?></span>
                                <span class="member-sub tabular"><?= Format::e((string) $log['member_code']) ?></span>
                            </div>
                            <a href="index.php?tab=attendance&amp;inspect=<?= (int) $log['member_id'] ?>" class="btn btn-ghost btn-sm" aria-label="History for <?= Format::e((string) $log['full_name']) ?>">History</a>
                        </li>
                    <?php endforeach; ?>
                </ol>
            <?php endif; ?>
        </section>

        <section class="att-charts">
            <div class="card">
                <div class="section-head">
                    <h2 class="section-title">Check-ins by hour</h2>
                </div>
                <?php Charts::hourly($attendance['hourly']); ?>
            </div>
            <div class="card">
                <div class="section-head">
                    <h2 class="section-title">Last 7 days</h2>
                </div>
                <?php Charts::daily($attendance['daily_trend']); ?>
            </div>
        </section>
        <?php
    }
}
