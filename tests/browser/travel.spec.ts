import { test,expect } from '@playwright/test';

test('traveler searches Goa, books a room, then cancels and sees the refund',async ({page})=>{
  await page.goto('/');
  await expect(page.getByRole('heading',{name:'Explore our stays'})).toBeVisible();
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.getByRole('button',{name:'Aarav Rao'})).toBeVisible();
  await page.getByPlaceholder('Where to?').fill('Goa');
  await page.getByRole('combobox',{name:'Guests',exact:true}).selectOption('1');
  await page.getByRole('button',{name:'Search stays'}).click();
  await expect(page.getByRole('heading',{name:'Stays in Goa'})).toBeVisible();
  await page.getByRole('article').filter({hasText:'Palm House Goa'}).getByRole('button',{name:'View rooms',exact:true}).click();
  await page.getByRole('button',{name:'Select room'}).first().click();
  await page.getByRole('button',{name:'Simulate payment'}).click();
  await expect(page.getByText('Booking confirmed. Your itinerary is ready.')).toBeVisible();
  await page.getByRole('button',{name:'Cancel booking'}).first().click();
  await expect(page.getByText('Booking cancelled.')).toBeVisible();
  await expect(page.getByText(/Refund recorded/).first()).toBeVisible();
});
