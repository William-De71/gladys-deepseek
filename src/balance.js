// -----------------------------------------------------------------------------
// The balance of the DeepSeek account (GET /user/balance, free): DeepSeek is
// prepaid, and the assistant stops with a 402 when the balance is spent.
//
// Read when the configuration is applied, every 30 minutes, and after the
// requests (at most every 5 minutes). It feeds the widget, the test button,
// the `get_balance` scene action and the `low_balance` scene trigger: one
// event when the balance falls below the threshold of the configuration, and
// again only after it went back above (a top-up). After a restart, a balance
// still below the threshold fires once more.
//
// A failed read keeps the last balance: the balance helps, it is never
// needed to answer.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';

const logger = createLogger({ name: 'balance' });

export const REFRESH_EVERY_MS = 30 * 60_000;
export const MIN_INTERVAL_MS = 5 * 60_000;
export const LOW_BALANCE_TRIGGER = 'low_balance';

/**
 * @description Build the balance monitor.
 * @param {object} options - Options.
 * @param {object} options.client - The DeepSeek client.
 * @param {() => object} options.getConfig - The normalized config.
 * @param {(key: string, data: object) => Promise<unknown>} options.publish - `gladys.publishSceneEvent`.
 * @param {() => number} [options.now] - Clock.
 * @returns {object} `{ refresh, state, start, stop, reset }`.
 */
export function createBalance({ client, getConfig, publish, now = Date.now }) {
  // { available, currency, total, granted, toppedUp, at } or null.
  let last = null;
  let readAt = 0;
  let low = false;
  let pending = null;
  let timer = null;

  const check = (balance) => {
    const threshold = getConfig().low_balance;
    if (!(threshold > 0) || !Number.isFinite(balance.total)) {
      low = false;
      return;
    }
    if (balance.total < threshold && !low) {
      low = true;
      logger.warn(`Balance ${balance.total} ${balance.currency} below ${threshold}`);
      Promise.resolve()
        .then(() =>
          publish(LOW_BALANCE_TRIGGER, {
            balance: balance.total,
            currency: balance.currency,
            threshold,
          }),
        )
        .catch((err) => logger.warn(`Scene event not published: ${err?.message ?? err}`));
    } else if (balance.total >= threshold) {
      low = false;
    }
  };

  /**
   * @description Read the balance.
   * @param {object} [options] - `{ force }`: read even when read less than 5 minutes ago.
   * @returns {Promise<object|null>} The last balance known.
   */
  async function refresh({ force = false } = {}) {
    if (!getConfig().api_key) {
      return last;
    }
    if (pending) {
      return pending;
    }
    if (!force && readAt && now() - readAt < MIN_INTERVAL_MS) {
      return last;
    }
    readAt = now();
    pending = (async () => {
      try {
        const balance = await client.balance();
        last = { ...balance, at: now() };
        check(balance);
      } catch (err) {
        logger.warn(`Balance not read: ${err?.message ?? err}`);
        if (force) {
          throw err;
        }
      } finally {
        pending = null;
      }
      return last;
    })();
    return pending;
  }

  return {
    refresh,

    /** @returns {object|null} The last balance read, `{ …, at }`. */
    state() {
      return last;
    },

    /** @description Read now and every 30 minutes. */
    start() {
      if (!timer) {
        timer = setInterval(() => {
          refresh().catch(() => {});
        }, REFRESH_EVERY_MS);
        timer.unref?.();
      }
    },

    stop() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    },

    /** @description Forget the balance (the API key changed). */
    reset() {
      last = null;
      readAt = 0;
      low = false;
    },
  };
}
