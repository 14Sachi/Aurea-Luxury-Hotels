import { test, expect } from '@playwright/test';

/**
 * End-to-end happy path for CI & local Playwright runs:
 * Demo guest login -> Destinations -> Udaipur -> Hotel -> Reserve suite -> Promo AUREA10
 * -> Hold suite -> Checkout (AUR-) -> My Trips -> Cancel hold.
 */
test('guest can explore destinations, apply promo, hold a suite, and cancel it in My Trips', async ({ page }) => {
  await page.goto('/login');

  const demoButton = page.getByRole('button', { name: 'Continue as demo guest' });
  await expect(demoButton).toBeVisible();
  await demoButton.click();
  await expect(page).toHaveURL(/\/trips/);

  await page.getByRole('link', { name: 'Destinations' }).first().click();
  await expect(page).toHaveURL(/\/destinations/);
  await page.getByRole('link', { name: /Udaipur/i }).first().click();
  await expect(page).toHaveURL(/\/destinations\/udaipur/);

  await page.getByRole('link', { name: /Tajara Lake Palace/i }).first().click();
  await expect(page).toHaveURL(/\/hotels\/pichola-palace-udaipur/);

  await page.getByRole('link', { name: 'Reserve suite' }).first().click();
  await expect(page).toHaveURL(/\/book\//);

  await page.getByLabel('Promo code').fill('AUREA10');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByText('Promo savings (AUREA10)')).toBeVisible();

  await page.getByRole('button', { name: 'Hold suite & continue to payment' }).click();
  await expect(page).toHaveURL(/\/checkout\//);
  await expect(page.getByText(/AUR-/)).toBeVisible();

  await page.getByRole('link', { name: 'Trips' }).first().click();
  await expect(page).toHaveURL(/\/trips/);
  const bookingCard = page.locator('article').filter({ hasText: 'Tajara Lake Palace' }).first();
  await expect(bookingCard).toBeVisible();

  await bookingCard.getByRole('button', { name: 'Cancel' }).click();
  await expect(bookingCard.getByText(/Cancelled/i)).toBeVisible();
});
