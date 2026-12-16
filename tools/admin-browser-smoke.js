// Evaluated with playwright-cli run-code against the production preview.
async function adminSmoke(page) {
  page.setDefaultTimeout(6500);
  const base = 'http://127.0.0.1:48179/give/admin/';
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  let admin = false;
  let fail = false;
  let exported;
  const gifts = [
    ['Marcus Vance', 45000, 15000, 1350, 'Building Fund'],
    ['Elena Rostova', 32000, 0, 734, 'Tithing Only'],
    ['David & Sarah Jenkins', 80000, 25000, 2340, 'Global Missions'],
    ['Hannah Okafor', 20000, 12500, 745, 'Youth Ministry'],
    ['Caleb Morales', 0, 17500, 0, 'Benevolence Fund'],
    ['Marcus Vance', 45000, 0, 1020, 'Tithing Only'],
    ['Ana Rivera', 5000, 5000, 250, 'Food pantry, Guatemala project'],
  ].map(([donor, tithe, offering, fee, funds], i) => ({
    id: String(i),
    date: '2026-12-' + String(15 - i).padStart(2, '0'),
    donor,
    tithe,
    offering,
    fee,
    funds,
    phone: '8175550142',
    email: donor.split(' ')[0].toLowerCase() + '@example.test',
    paid: tithe + offering + fee,
    calculated: i > 4,
  }));
  function assert(ok, msg) {
    if (!ok) throw Error(msg);
  }
  await page.route('**/*', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === new URL(base).origin) return route.continue();
    if (!url.pathname.includes('/api/admin/')) {
      errors.push('Unexpected request to ' + url.pathname);
      return route.abort();
    }
    const headers = {
      'Access-Control-Allow-Origin': new URL(base).origin,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    };
    const json = (data, status = 200) =>
      route.fulfill({ headers, status, json: data });
    if (request.method() === 'OPTIONS') return json({});
    if (url.pathname.endsWith('/requestOtp'))
      return json({ success: true, remainingMs: 28800000 });
    if (url.pathname.endsWith('/verifyOtp')) admin = true;
    if (url.pathname.endsWith('/signOut')) {
      admin = false;
      return json({ success: true, remainingMs: 28800000 });
    }
    if (!admin) return json({}, 401);
    if (url.pathname.includes('/auth/'))
      return json({ success: true, remainingMs: 28800000 });
    if (fail) return json({}, 500);
    const query = url.searchParams;
    if (url.pathname.endsWith('/export')) {
      exported = [query.get('search'), query.get('type')];
      return route.fulfill({
        headers,
        contentType: 'text/csv',
        body: 'Donor,Total Paid\r\nMarcus Vance,613.50\r\n',
      });
    }
    const rows = gifts.filter(
      (gift) =>
        gift.donor.toLowerCase().includes(query.get('search').toLowerCase()) &&
        (query.get('type') === 'all' ||
          (query.get('type') === 'tithing' ? gift.tithe : gift.offering))
    );
    const totals = {};
    for (const key of ['tithe', 'offering', 'fee', 'paid'])
      totals[key] = rows.reduce((sum, row) => sum + row[key], 0);
    return json({
      rows,
      totals,
      count: rows.length,
      calculatedCount: rows.filter((row) => row.calculated).length,
      page: 1,
      pageSize: 50,
    });
  });
  const button = (name) => page.getByRole('button', { name, exact: true });
  const capture = async (name) =>
    page.screenshot({
      path: 'output/playwright/admin-' + name + '.png',
      fullPage: true,
    });
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto(base);
  const phone = page.getByLabel('Phone number');
  await phone.waitFor();
  await capture('signin');
  await phone.fill('8175550123');
  await phone.press('Enter');
  await page.getByLabel('Verification code').fill('123456');
  await button('Sign in as admin').press('Enter');
  await page.locator('tbody').waitFor();
  await page.reload();
  await page.locator('tbody').waitFor();
  assert(page.url() === base, 'Dashboard URL changed');
  for (const width of [1440, 1120, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 920 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      ),
      'Overflow at ' + width
    );
    await capture(width);
  }
  await page.setViewportSize({ width: 1440, height: 950 });
  await button('Offerings').focus();
  await page.keyboard.press('Space');
  await page
    .getByRole('button', { name: 'Offerings', pressed: true, exact: true })
    .waitFor();
  await page.keyboard.press('Tab');
  const search = page.getByRole('searchbox');
  assert(
    await search.evaluate((el) => el === document.activeElement),
    'Search unreachable'
  );
  await search.fill('Marcus');
  await page.getByText('1 gift', { exact: true }).waitFor();
  const download = page.waitForEvent('download');
  await button('Export CSV').click();
  const file = await download;
  assert(
    /^faith-giving-donations-\d{4}-\d{2}-\d{2}\.csv$/.test(
      file.suggestedFilename()
    ),
    'Wrong filename'
  );
  assert(
    exported.join(',') === 'Marcus,offerings',
    'Export did not use active filters'
  );
  await search.fill('nothing');
  await button('Clear filters').waitFor();
  await button('Export CSV').click();
  await page.getByText('There are no donations to export.').waitFor();
  fail = true;
  await button('Clear filters').click();
  await button('Try again').waitFor();
  assert((await page.locator('dd').count()) === 0, 'Stale totals');
  fail = false;
  await button('Try again').click();
  await page.locator('tbody').waitFor();
  await button('Sign out').click();
  await phone.waitFor();
  assert(!errors.length, JSON.stringify(errors));
  return 'Admin smoke passed';
}
