<?php

declare(strict_types=1);

namespace App\Views;

use DateTimeImmutable;

final class Charts
{
    public static function hourLabel(int $hour): string
    {
        if ($hour === 0) {
            return '12a';
        }
        if ($hour === 12) {
            return '12p';
        }
        return $hour > 12 ? ($hour - 12) . 'p' : $hour . 'a';
    }

    public static function hourLong(int $hour): string
    {
        return (new DateTimeImmutable('today'))->setTime($hour, 0)->format('g A');
    }

    public static function peakHour(array $hourly): ?int
    {
        $peak = null;
        $best = 0;
        foreach ($hourly as $hour => $visits) {
            if ((int) $visits > $best) {
                $best = (int) $visits;
                $peak = (int) $hour;
            }
        }
        return $peak;
    }

    public static function hourly(array $hourly): void
    {
        $max = max(1, ...array_map('intval', array_values($hourly)));
        $peak = self::peakHour($hourly);
        $nowHour = (int) (new DateTimeImmutable('now'))->format('G');
        $total = array_sum(array_map('intval', $hourly));
        $summary = $total === 0
            ? 'No check-ins yet today.'
            : Format::plural($total, 'check-in') . ' today. Busiest hour ' . self::hourLong((int) $peak) . ' with ' . $hourly[$peak] . '.';
        ?>
        <figure class="chart chart-hourly">
            <div class="chart-plot" aria-hidden="true" style="--cols: <?= count($hourly) ?>;">
                <?php foreach ($hourly as $hour => $visits): ?>
                    <?php
                    $hour = (int) $hour;
                    $visits = (int) $visits;
                    $pct = $visits === 0 ? 0 : max(6, (int) round(($visits / $max) * 100));
                    $classes = ['chart-col'];
                    if ($hour === $peak) {
                        $classes[] = 'is-peak';
                    }
                    if ($hour === $nowHour) {
                        $classes[] = 'is-now';
                    }
                    if ($hour % 3 !== 0) {
                        $classes[] = 'is-minor';
                    }
                    ?>
                    <div class="<?= implode(' ', $classes) ?>">
                        <span class="chart-value"><?= $visits > 0 ? $visits : '' ?></span>
                        <div class="chart-track">
                            <div class="chart-bar<?= $visits === 0 ? ' is-zero' : '' ?>" style="height: <?= $pct ?>%;"></div>
                        </div>
                        <span class="chart-label"><?= $hour === $nowHour ? 'Now' : Format::e(self::hourLabel($hour)) ?></span>
                    </div>
                <?php endforeach; ?>
            </div>
            <figcaption class="chart-key">
                <?php if ($peak !== null): ?>
                    <span class="chart-key-item"><span class="chart-swatch is-peak"></span>Busiest hour</span>
                <?php endif; ?>
                <?php if (array_key_exists($nowHour, $hourly)): ?>
                    <span class="chart-key-item"><span class="chart-swatch is-now"></span>This hour</span>
                <?php endif; ?>
            </figcaption>
            <div class="visually-hidden"><table>
                <caption><?= Format::e($summary) ?></caption>
                <thead><tr><th scope="col">Hour</th><th scope="col">Check-ins</th></tr></thead>
                <tbody>
                    <?php foreach ($hourly as $hour => $visits): ?>
                        <tr><th scope="row"><?= Format::e(self::hourLong((int) $hour)) ?></th><td><?= (int) $visits ?></td></tr>
                    <?php endforeach; ?>
                </tbody>
            </table></div>
        </figure>
        <?php
    }

    public static function daily(array $dailyTrend): void
    {
        $counts = array_map(static fn (array $d): int => (int) $d['visits'], $dailyTrend);
        $max = max(1, ...$counts);
        $lastIndex = count($dailyTrend) - 1;
        $total = array_sum($counts);
        ?>
        <figure class="chart chart-daily">
            <div class="chart-plot" aria-hidden="true" style="--cols: <?= count($dailyTrend) ?>;">
                <?php foreach (array_values($dailyTrend) as $i => $day): ?>
                    <?php
                    $v = (int) $day['visits'];
                    $pct = $v === 0 ? 0 : max(6, (int) round(($v / $max) * 100));
                    ?>
                    <div class="chart-col<?= $i === $lastIndex ? ' is-now' : '' ?>">
                        <span class="chart-value"><?= $v ?></span>
                        <div class="chart-track">
                            <div class="chart-bar<?= $v === 0 ? ' is-zero' : '' ?>" style="height: <?= $pct ?>%;"></div>
                        </div>
                        <span class="chart-label"><?= $i === $lastIndex ? 'Today' : Format::e((string) $day['label']) ?></span>
                    </div>
                <?php endforeach; ?>
            </div>
            <div class="visually-hidden"><table>
                <caption><?= Format::e(Format::plural($total, 'check-in') . ' in the last 7 days.') ?></caption>
                <thead><tr><th scope="col">Day</th><th scope="col">Check-ins</th></tr></thead>
                <tbody>
                    <?php foreach (array_values($dailyTrend) as $i => $day): ?>
                        <tr><th scope="row"><?= Format::e($i === $lastIndex ? 'Today' : (new DateTimeImmutable((string) $day['date']))->format('l, M j')) ?></th><td><?= (int) $day['visits'] ?></td></tr>
                    <?php endforeach; ?>
                </tbody>
            </table></div>
        </figure>
        <?php
    }
}
