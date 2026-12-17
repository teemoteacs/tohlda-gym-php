<?php

declare(strict_types=1);

namespace App;

use App\Domain\Channel;
use App\Domain\PlanType;
use DateTimeImmutable;
use PDO;

final class Seeder
{
    public static function seedIfEmpty(PDO $pdo, DateTimeImmutable $now): bool
    {
        $count = (int) $pdo->query('SELECT COUNT(*) FROM members')->fetchColumn();
        if ($count > 0) {
            return false;
        }
        self::resetAndSeed($pdo, $now);
        return true;
    }

    public static function resetAndSeed(PDO $pdo, DateTimeImmutable $now): void
    {
        $pdo->exec('DELETE FROM notification_dispatches');
        $pdo->exec('DELETE FROM attendance_logs');
        $pdo->exec('DELETE FROM memberships');
        $pdo->exec('DELETE FROM members');

        $repo = new GymRepository($pdo);
        $repo->ensureDefaultTemplates();

        $today = $now->setTime(0, 0, 0);

        $idMarco = $repo->registerMember(
            fullName: 'Marco Villanueva',
            phone: '09171234501',
            email: 'marco.villanueva@example.ph',
            messengerPsid: 'psid_marco_101',
            preferredChannel: Channel::Sms,
            planType: PlanType::Monthly,
            amountPhp: 1500,
            paymentMethod: 'GCash',
            referenceNo: 'GC-908112',
            startsOn: $today->modify('-23 days'),
            notes: 'Morning strength block',
            paidAt: $today->modify('-23 days')->setTime(9, 15)
        );
        self::insertCustomExpiry($pdo, $idMarco, $today->modify('-23 days'), $today->modify('+7 days'));
        self::addVisit($pdo, $idMarco, $today->setTime(7, 20));
        self::addVisit($pdo, $idMarco, $today->modify('-2 days')->setTime(7, 35));

        $idPatricia = $repo->registerMember(
            fullName: 'Patricia Santos',
            phone: '09182345602',
            email: 'patricia.santos@example.ph',
            messengerPsid: 'psid_patricia_102',
            preferredChannel: Channel::Email,
            planType: PlanType::Annual,
            amountPhp: 14000,
            paymentMethod: 'Card',
            referenceNo: 'POS-44109',
            startsOn: $today->modify('-362 days'),
            notes: 'Annual VIP locker #14',
            paidAt: $today->modify('-362 days')->setTime(14, 10)
        );
        self::insertCustomExpiry($pdo, $idPatricia, $today->modify('-362 days'), $today->modify('+3 days'));
        self::addVisit($pdo, $idPatricia, $today->setTime(17, 45));
        self::addVisit($pdo, $idPatricia, $today->modify('-1 day')->setTime(18, 10));

        $idKevin = $repo->registerMember(
            fullName: 'Kevin Mendoza',
            phone: '09193456703',
            email: 'kevin.mendoza@example.ph',
            messengerPsid: 'psid_kevin_103',
            preferredChannel: Channel::Messenger,
            planType: PlanType::Monthly,
            amountPhp: 1500,
            paymentMethod: 'Maya',
            referenceNo: 'MY-33821',
            startsOn: $today->modify('-30 days'),
            notes: 'Prefers FB Messenger reminders',
            paidAt: $today->modify('-30 days')->setTime(11, 5)
        );
        self::insertCustomExpiry($pdo, $idKevin, $today->modify('-30 days'), $today);
        self::addVisit($pdo, $idKevin, $today->modify('-3 days')->setTime(19, 5));

        $idAngela = $repo->registerMember(
            fullName: 'Angela Reyes',
            phone: '09204567804',
            email: 'angela.reyes@example.ph',
            messengerPsid: 'psid_angela_104',
            preferredChannel: Channel::Sms,
            planType: PlanType::Annual,
            amountPhp: 14000,
            paymentMethod: 'Bank Transfer',
            referenceNo: 'BPI-772310',
            startsOn: $today->modify('-120 days'),
            notes: 'Annual member on travel hiatus',
            paidAt: $today->modify('-120 days')->setTime(16, 0)
        );
        self::addVisit($pdo, $idAngela, $today->modify('-34 days')->setTime(18, 15));

        $idJerome = $repo->registerMember(
            fullName: 'Jerome Bautista',
            phone: '09215678905',
            email: 'jerome.bautista@example.ph',
            messengerPsid: '',
            preferredChannel: Channel::Sms,
            planType: PlanType::Monthly,
            amountPhp: 1500,
            paymentMethod: 'Cash',
            referenceNo: 'OR-1042',
            startsOn: $today->modify('-42 days'),
            notes: 'Follow up for renewal offer',
            paidAt: $today->modify('-42 days')->setTime(10, 30)
        );
        self::insertCustomExpiry($pdo, $idJerome, $today->modify('-42 days'), $today->modify('-12 days'));
        self::addVisit($pdo, $idJerome, $today->modify('-15 days')->setTime(17, 20));

        $idClarisse = $repo->registerMember(
            fullName: 'Clarisse Dela Cruz',
            phone: '09226789006',
            email: 'clarisse.delacruz@example.ph',
            messengerPsid: 'psid_clarisse_106',
            preferredChannel: Channel::Email,
            planType: PlanType::Monthly,
            amountPhp: 1500,
            paymentMethod: 'GCash',
            referenceNo: 'GC-551902',
            startsOn: $today->modify('-65 days'),
            notes: 'Returning member, 3rd consecutive month',
            paidAt: $today->modify('-65 days')->setTime(13, 0)
        );
        self::insertCustomExpiry($pdo, $idClarisse, $today->modify('-65 days'), $today->modify('-35 days'));
        $repo->renewMembership(
            memberId: $idClarisse,
            planType: PlanType::Monthly,
            amountPhp: 1500,
            paymentMethod: 'GCash',
            referenceNo: 'GC-789301',
            today: $today->modify('-4 days'),
            paidAt: $today->modify('-4 days')->setTime(15, 30)
        );
        self::addVisit($pdo, $idClarisse, $today->setTime(8, 10));
        self::addVisit($pdo, $idClarisse, $today->modify('-1 day')->setTime(8, 25));
        self::addVisit($pdo, $idClarisse, $today->modify('-4 days')->setTime(15, 35));

        $idRafael = $repo->registerMember(
            fullName: 'Rafael Tolentino Jr.',
            phone: '09178889907',
            email: 'rafael.tolentino@example.ph',
            messengerPsid: 'psid_rafael_107',
            preferredChannel: Channel::Sms,
            planType: PlanType::Annual,
            amountPhp: 14000,
            paymentMethod: 'Card',
            referenceNo: 'POS-99812',
            startsOn: $today,
            notes: 'Signed up today for annual plan',
            paidAt: $today->setTime(10, 45)
        );
        self::addVisit($pdo, $idRafael, $today->setTime(10, 50));

        $idBianca = $repo->registerMember(
            fullName: 'Bianca Navarro',
            phone: '09175550108',
            email: 'bianca.navarro@example.ph',
            messengerPsid: 'psid_bianca_108',
            preferredChannel: Channel::Sms,
            planType: PlanType::Monthly,
            amountPhp: 1500,
            paymentMethod: 'GCash',
            referenceNo: 'GC-998771',
            startsOn: $today,
            notes: 'New walk-in registration today',
            paidAt: $today->setTime(18, 5)
        );
        self::addVisit($pdo, $idBianca, $today->setTime(18, 12));

        $idPaolo = $repo->registerMember(
            fullName: 'Paolo Soriano',
            phone: '09167770209',
            email: 'paolo.soriano@example.ph',
            messengerPsid: '',
            preferredChannel: Channel::Email,
            planType: PlanType::Monthly,
            amountPhp: 1500,
            paymentMethod: 'Cash',
            referenceNo: 'OR-1088',
            startsOn: $today->modify('-11 days'),
            notes: 'Evening hypertrophy group',
            paidAt: $today->modify('-11 days')->setTime(19, 0)
        );
        self::addVisit($pdo, $idPaolo, $today->setTime(18, 40));
        self::addVisit($pdo, $idPaolo, $today->modify('-3 days')->setTime(19, 15));
        self::addVisit($pdo, $idPaolo, $today->modify('-5 days')->setTime(18, 50));

        $idCamille = $repo->registerMember(
            fullName: 'Camille Aquino',
            phone: '09159990310',
            email: 'camille.aquino@example.ph',
            messengerPsid: '',
            preferredChannel: Channel::Sms,
            planType: PlanType::Monthly,
            amountPhp: 1500,
            paymentMethod: 'Maya',
            referenceNo: 'MY-10029',
            startsOn: $today->modify('-62 days'),
            notes: 'Expired last month and inactive over 30 days',
            paidAt: $today->modify('-62 days')->setTime(12, 20)
        );
        self::insertCustomExpiry($pdo, $idCamille, $today->modify('-62 days'), $today->modify('-32 days'));
        self::addVisit($pdo, $idCamille, $today->modify('-38 days')->setTime(16, 40));

        $dispatcher = new NotificationDispatcher();
        $engine = new ReminderEngine($pdo, $repo, $dispatcher);
        $engine->runAutomated($now);
    }

    private static function insertCustomExpiry(PDO $pdo, int $memberId, DateTimeImmutable $startsOn, DateTimeImmutable $expiresOn): void
    {
        $stmt = $pdo->prepare('UPDATE memberships SET starts_on = :s, expires_on = :e WHERE member_id = :id');
        $stmt->execute([
            ':s' => $startsOn->format('Y-m-d'),
            ':e' => $expiresOn->format('Y-m-d'),
            ':id' => $memberId,
        ]);
    }

    private static function addVisit(PDO $pdo, int $memberId, DateTimeImmutable $when): void
    {
        $stmt = $pdo->prepare(
            'INSERT INTO attendance_logs (member_id, checked_in_at, checkin_date, checkin_hour, source)
             VALUES (:id, :at, :d, :h, :src)'
        );
        $stmt->execute([
            ':id' => $memberId,
            ':at' => $when->format('Y-m-d H:i:s'),
            ':d' => $when->format('Y-m-d'),
            ':h' => (int) $when->format('G'),
            ':src' => 'kiosk',
        ]);
    }
}
