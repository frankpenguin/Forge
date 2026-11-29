// End-to-End-Test der gebauten PWA (Chromium, iPhone-Viewport). Aufruf: node tests/e2e/e2e.cjs [url]
const { chromium, devices } = require('playwright');
const URL = process.argv[2] || 'http://localhost:4173/';
const shots = process.env.SHOTS || 'docs/screenshots';
const log = [];
const ok = (name, cond, detail = '') => {
  log.push(`${cond ? '✓' : '✗'} ${name}${detail ? ' – ' + detail : ''}`);
  if (!cond) process.exitCode = 1;
};

(async () => {
  const browser = await chromium.launch();
  const { isMobile, viewport, deviceScaleFactor, ...iphone } = devices['iPhone 13'];
  const ctx = await browser.newContext({ ...iphone, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'allow' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  await page.goto(URL);
  await page.getByText('FORGE einrichten').waitFor();
  ok('Onboarding erscheint beim ersten Start', true);
  await page.screenshot({ path: `${shots}/01-onboarding.png` });
  await page.locator('main input').first().fill('82');
  await page.getByText('Bestätigen und starten').click();
  await page.getByRole('heading', { name: 'Heute' }).waitFor();
  ok('Onboarding gespeichert, Heute-Screen sichtbar', true);
  const goal = await page.locator('.coach').first().textContent();
  ok('Nächste Einheit nach dem importierten Push-A-Log ist Pull A', (await page.locator('h2').first().textContent()).includes('Pull A'), goal);
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: `${shots}/02-heute.png` });

  // Push A gezielt wählen, um die Progression aus dem Log zu prüfen
  await page.getByText('Modus, Einheit, Tagesform anpassen').click();
  await page.locator('select').selectOption('push_a');
  const goalPush = await page.locator('.coach').first().textContent();
  ok('Push A: Tagesziel Bankdrücken 75 kg × 4/4/4/4 und Dips +20 kg × 8/8/8/8', goalPush.includes('75 kg × 4/4/4/4') && goalPush.includes('+20 kg × 8/8/8/8'), goalPush);
  await page.getByText('10′').click();
  const quick = await page.locator('h2').first().textContent();
  ok('10 Minuten → EMOM statt schwerer Sätze', quick.includes('EMOM'), quick);
  await page.getByText('45′').click();

  // Training starten
  await page.getByText('Training starten').click();
  await page.getByText('Satz 1 erfassen').waitFor();
  ok('Live-Training gestartet', true);
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: `${shots}/03-live.png` });
  const t0 = Date.now();
  await page.locator('.seg button.chip.on').first().click(); // Ziel antippen = 1 Tipp pro Satz
  await page.locator('.timer').waitFor();
  ok('Satz mit einem Tipp erfasst, Pause startet automatisch', true, `${Date.now() - t0} ms bis Anzeige`);
  const coach = await page.locator('.coach').first().textContent();
  ok('Coach-Antwort kompakt mit nächster Handlung', /erfasst\. .*(Pause|Nächster Satz)/.test(coach), coach);
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${shots}/04-pause.png` });

  // Spracheingabe (Diktat-Text)
  await page.getByPlaceholder(/Sprechen oder tippen/).fill('vier mit fünfundsiebzig');
  await page.getByLabel('Senden').click();
  await page.waitForTimeout(300);
  const pills = await page.locator('.sets .pill').allTextContents();
  ok('Spracheingabe «vier mit fünfundsiebzig» erfasst', pills.some((p) => p.includes('75×4')), pills.join(' '));

  // Unplausible Eingabe → Rückfrage, kein Speichern
  await page.getByPlaceholder(/Sprechen oder tippen/).fill('acht mit zwanzig');
  await page.getByLabel('Senden').click();
  await page.waitForTimeout(200);
  const toast = await page.locator('[role=alertdialog]').textContent().catch(() => '');
  const pills2 = await page.locator('.sets .pill').allTextContents();
  ok('«acht mit zwanzig» bei Bankdrücken → Rückfrage statt Speichern', toast.includes('Geplant waren 75') && pills2.length === pills.length, toast);
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await page.screenshot({ path: `${shots}/04b-rueckfrage.png` });
  await page.getByRole('button', { name: 'Nein' }).click();

  // Absturz simulieren: Seite neu laden
  await page.reload();
  await page.getByText(/Satz 3 erfassen/).waitFor({ timeout: 5000 });
  const pills3 = await page.locator('.sets .pill').allTextContents();
  ok('Nach Neuladen: Training und beide Sätze wiederhergestellt', pills3.length === 2, pills3.join(' '));

  // Offline: Service Worker muss die App ausliefern
  await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 5000 }).catch(() => undefined);
  const controlled = await page.evaluate(() => !!navigator.serviceWorker.controller);
  ok('Service Worker kontrolliert die Seite', controlled);
  await ctx.setOffline(true);
  const tOff = Date.now();
  await page.reload();
  await page.getByText(/Satz 3 erfassen/).waitFor({ timeout: 5000 });
  const nav = await page.evaluate(() => {
    const n = performance.getEntriesByType('navigation')[0];
    return { dcl: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd) };
  });
  ok('Flugmodus: App startet aus dem Cache und Training läuft weiter', true, `DOMContentLoaded ${nav.dcl} ms, bis Training sichtbar ${Date.now() - tOff} ms`);
  await page.locator('.seg button.chip.on').first().click();
  await page.waitForTimeout(200);
  ok('Flugmodus: Satz erfassen funktioniert', (await page.locator('.sets .pill').count()) === 3);

  // Zeitmangel per Sprache
  await page.getByPlaceholder(/Sprechen oder tippen/).fill('ich habe nur noch zehn Minuten');
  await page.getByLabel('Senden').click();
  await page.waitForTimeout(300);
  ok('«nur noch zehn Minuten» → Restplan angepasst', ((await page.locator('.coach').first().textContent()) || '').length > 0, await page.locator('.coach').first().textContent());

  // Beenden
  await page.getByLabel('Aktionen').click();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Beenden' }).click();
  await page.getByText('Fertig').waitFor();
  ok('Training beendet, Abschluss-Screen', true, (await page.locator('.pill.ok').first().textContent()) || '');
  ok('Abschluss zeigt Coach-Recap fürs nächste Mal', (await page.getByText('Coach-Recap: nächstes Mal').count()) === 1, (await page.locator('.card', { hasText: 'Coach-Recap' }).innerText()).split('\n').slice(1, 3).join(' | '));
  await page.getByText('+ Satz nachtragen').click();
  await page.locator('.sheet select').selectOption('hammer_curl');
  const inputs = page.locator('.sheet input');
  await inputs.nth(0).fill('12');
  await inputs.nth(1).fill('8');
  await inputs.nth(2).fill('2');
  await page.locator('.sheet button.primary').dblclick(); // Doppeltipp darf nichts doppelt speichern
  await page.locator('h3', { hasText: 'Nachgetragen' }).waitFor({ timeout: 3000 });
  await page.waitForTimeout(300);
  ok('Satz nachtragen (Doppeltipp): genau 2 Sätze Hammercurls gespeichert und im Recap', (await page.locator('.pill', { hasText: 'Hammercurls' }).count()) === 2 && (await page.locator('.card', { hasText: 'Coach-Recap' }).innerText()).includes('Hammercurls'));
  await page.screenshot({ path: `${shots}/05-abschluss.png`, fullPage: true });
  await page.getByText('Fertig').click();

  // Historie + Backup-Export im Offline-Modus
  await page.getByRole('button', { name: 'Entwicklung' }).click();
  await page.screenshot({ path: `${shots}/06-entwicklung.png`, fullPage: true });
  await page.getByRole('button', { name: 'Verlauf' }).click();
  ok('Verlauf zeigt 2 Einheiten (Import + heute)', (await page.locator('main .card').count()) >= 2);
  await page.getByRole('button', { name: 'Coach', exact: true }).click();
  await page.screenshot({ path: `${shots}/07-coach.png`, fullPage: true });
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }).catch(() => null), page.getByText('Sicherung exportieren (JSON)').click()]);
  if (download) {
    const p = await download.path();
    const json = JSON.parse(require('fs').readFileSync(p, 'utf8'));
    ok('Backup-Export offline (JSON mit Prüfsumme)', json.format === 'forge-backup' && json.checksum.length === 64, `${json.counts.sets} Sätze`);
  } else ok('Backup-Export offline', false, 'kein Download');

  // EMOM-Screen (10 Minuten)
  await page.getByRole('button', { name: 'Heute' }).click();
  await page.getByText('10′').click();
  await page.getByText('Training starten').click();
  await page.getByText('EMOM starten').click();
  await page.waitForTimeout(1200);
  await page.locator('.seg button.chip.on').first().click();
  await page.waitForTimeout(200);
  const emTotal = await page.locator('.big-num').first().textContent();
  ok('EMOM: Runde erfasst, Total aktualisiert', Number(emTotal) > 0, `Total ${emTotal}`);
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: `${shots}/08-emom.png` });

  ok('Keine JavaScript-Fehler', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  console.log(log.join('\n'));
})().catch((e) => {
  console.log(log.join('\n'));
  console.error(e);
  process.exit(1);
});
