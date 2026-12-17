# Tohlda Gym Management System

Tohlda Gym Management System is a pure PHP 8.2 membership, attendance, revenue, and automated reminder application built for Tohlda Gym operations.

## Capabilities

- **Dashboard metrics.** Tracks active, expiring within 7 days, expiring today, and expired unrenewed memberships across monthly and annual plans.
- **Revenue and cohorts.** Computes daily, weekly, and monthly sales alongside new registrations and returning members.
- **Attendance and customer traffic.** Logs front-desk check-ins by member code or name, prevents accidental double taps within 10 minutes, and charts hourly and 7-day visit traffic.
- **Membership and payment ledger.** Stores registration dates, renewal cycles, expiration dates, payment methods, receipt references, and per-member visit history.
- **Automated reminders.** Detects memberships at 7 days, 3 days, and 0 days before expiration plus members with 30 or more days without a gym visit.
- **Multi-channel templates.** Ships editable Taglish templates for SMS (Semaphore PH), Email (Resend), and Facebook Messenger (Meta Send API) with an idempotent dispatch log.

## Requirements

- PHP 8.2 or newer with `pdo_sqlite` (default) or `pdo_mysql`, `mbstring`, and `curl`

## Run locally

1. Clone the repository and enter the project folder:

	```powershell
	git clone git@github.com:teemoteacs/tohlda-gym-php.git
	cd tohlda-gym-php
	```

2. Install the team agent skills (`backnotprop/pstack` and `emilkowalski/skills`):

	```powershell
	./scripts/install-skills.ps1
	```

	On macOS or Linux, run `./scripts/install-skills.sh`.

3. Copy `.env.example` to `.env` if you want to customize prices, database credentials, or live messaging keys:

	```powershell
	Copy-Item .env.example .env
	```

4. Seed sample data and start the PHP development server:

	```powershell
	C:\xampp\php\php.exe bin/seed.php
	C:\xampp\php\php.exe -S 127.0.0.1:8080 -t public
	```

5. Open `http://127.0.0.1:8080` in your browser. If you place the folder inside `C:\xampp\htdocs\tohlda-gym-php`, open `http://localhost/tohlda-gym-php/`.

## Switch to MySQL on XAMPP

1. Create a `tohlda_gym` database in phpMyAdmin or the MySQL CLI.
2. Update `.env`:

	```ini
	DB_DSN="mysql:host=127.0.0.1;port=3306;dbname=tohlda_gym;charset=utf8mb4"
	DB_USER="root"
	DB_PASS=""
	```

3. Run `php bin/seed.php` to create the tables from `database/schema.mysql.sql` and load initial records.

## Schedule automated reminders

Run the reminder check daily at 8:00 AM through Windows Task Scheduler or cron:

```powershell
C:\xampp\php\php.exe bin/run-reminders.php
```

The unique key on `(member_id, trigger_type, anchor_date, channel)` guarantees that repeated runs on the same day never send duplicate notifications.

## Verify changes

Run the verification script before pushing commits:

```powershell
C:\xampp\php\php.exe tests/verify.php
```
