// The server decides availability; failure never advertises new quote access.
(() => {
  const existingNotice = document.getElementById('availabilityNotice');
  const banner = existingNotice || document.createElement('p');
  banner.id = 'availabilityNotice'; banner.setAttribute('role', 'status');
  if (!existingNotice) banner.style.cssText = 'padding:16px;margin:0;background:#fff3cd;color:#342800;text-align:center';
  if (!existingNotice) banner.textContent = 'Checking new repair quote availability. Account access and history depend on service availability.';
  if (!existingNotice) document.body.prepend(banner);
  const controls = [...document.querySelectorAll('[data-view="quote"], a[href*="view%3Dquote"], #startSubscriptionBtn, #manageBillingBtn, #submitRepairBtn, #view-quote button[type="submit"], #ownerRequestForm button[type="submit"]')];
  const originallyDisabled = new Map(controls.map(el => [el, el.disabled]));
  function lock() { controls.forEach(el => { el.setAttribute('aria-disabled', 'true'); if (el.tagName === 'BUTTON') el.disabled = true; }); }
  lock();
  controls.forEach(el => el.addEventListener('click', event => { if (el.getAttribute('aria-disabled') === 'true') { event.preventDefault(); event.stopImmediatePropagation(); } }, true));
  const message = document.createElement('span');
  const retry = document.createElement('button');
  retry.id = 'availabilityRetry'; retry.type = 'button';
  retry.textContent = 'Retry availability check'; retry.hidden = true;
  banner.replaceChildren(message, document.createTextNode(' '), retry);
  let inFlight = false;
  retry.addEventListener('click', checkAvailability);
  async function checkAvailability() {
  if (inFlight) return;
  inFlight = true; retry.disabled = true;
  message.textContent = 'Checking availability. This may take up to 30 seconds while the service starts. New requests and checkout remain closed.';
  let timer;
  try {
    const controller = new AbortController();
    // Allow cold starts, but bound fetch AND body reading. Only the winning
    // result can update controls, even if an aborted body settles late.
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error('Availability check timed out'));
        controller.abort();
      }, 30000);
    });
    const request = (async () => {
      const response = await fetch((window.APP_CONFIG?.API_BASE || '') + '/api/availability', { method: 'GET', cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error('Unavailable');
      return response.json();
    })();
    const data = await Promise.race([request, deadline]);
    retry.hidden = true;
    if (data.billingMode === 'enabled') {
      banner.remove(); controls.forEach(el => { el.removeAttribute('aria-disabled'); if (el.tagName === 'BUTTON') el.disabled = originallyDisabled.get(el); });
      return;
    }
    const providerPage = /\/pricing(?:\.html)?\/?$/.test(window.location.pathname);
    message.textContent = existingNotice ? 'New repair requests are not open yet. Account access and history depend on service availability.' : providerPage
      ? 'Repair-shop subscriptions are coming soon. Checkout is currently closed; Account access and history depend on service availability.'
      : 'Repair requests and quotes are coming soon. Platform use is free for vehicle owners; repair work is priced separately. Account access and history depend on service availability.';
    controls.forEach(el => {
      if (el.id === 'startSubscriptionBtn') el.textContent = 'Shop subscriptions coming soon';
      else if (el.id !== 'manageBillingBtn') el.textContent = 'Repair quotes coming soon';
    });
    const headline = document.getElementById('heroHeadline');
    if (headline) headline.textContent = 'Repair quotes are coming soon.';
  } catch {
    message.textContent = 'We cannot confirm availability right now. You can retry the availability check. New requests and checkout remain closed. Account access and history depend on service availability.';
    retry.hidden = false;
  } finally {
    clearTimeout(timer);
    inFlight = false; retry.disabled = false;
  }
  }
  checkAvailability();
})();
