import { test, expect, APIRequestContext } from '@playwright/test';

// Checks OrangeHRM's own REST API, unlike api.spec.ts which uses a
// public practice API and cannot catch an OrangeHRM bug.
const BASE = 'https://opensource-demo.orangehrmlive.com/web/index.php';

async function loginViaApi(request: APIRequestContext, username: string, password: string) {
  const loginPage = await request.get(`${BASE}/auth/login`);
  expect(loginPage.status()).toBe(200);

  const token = (await loginPage.text()).match(/:token="&quot;([^&]+)&quot;"/)?.[1];
  expect(token, 'CSRF token on the login page').toBeTruthy();

  const response = await request.post(`${BASE}/auth/validate`, {
    form: { _token: token!, username, password },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(302);
  return response.headers()['location'] ?? '';
}

test.describe('OrangeHRM API', () => {
  test('employee API rejects requests without a session', async ({ request }) => {
    const response = await request.get(`${BASE}/api/v2/pim/employees?limit=1`);
    expect(response.status()).toBe(401);
  });

  test('wrong password does not create a session', async ({ request }) => {
    const location = await loginViaApi(request, 'Admin', 'wrongpassword');
    expect(location).toContain('/auth/login');

    const response = await request.get(`${BASE}/api/v2/pim/employees?limit=1`);
    expect(response.status()).toBe(401);
  });

  test('created employee can be found by name', async ({ request }) => {
    const location = await loginViaApi(request, 'Admin', 'admin123');
    expect(location).toContain('/dashboard');

    const stamp = String(Date.now());
    const firstName = `Api${stamp}`;
    const lastName = 'Audit';

    const created = await request.post(`${BASE}/api/v2/pim/employees`, {
      data: { firstName, middleName: '', lastName, employeeId: stamp.slice(-8) },
    });
    expect(created.status()).toBe(200);
    const { data: employee } = await created.json();
    expect(employee.firstName).toBe(firstName);
    expect(employee.empNumber).toBeGreaterThan(0);

    const search = await request.get(`${BASE}/api/v2/pim/employees`, {
      params: { nameOrId: firstName, limit: 50 },
    });
    expect(search.status()).toBe(200);
    const { data: results } = await search.json();
    expect(results).toContainEqual(
      expect.objectContaining({ empNumber: employee.empNumber, firstName, lastName })
    );
  });
});
