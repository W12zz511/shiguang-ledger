'use strict';

const express = require('express');
const { RATE_API } = require('../config');
const { wrap, fail } = require('../util');

const router = express.Router();

/** 离线兜底汇率（以 1 CNY 为基准，仅用于演示 API 失败时的降级） */
const FALLBACK = {
  CNY: 1, USD: 0.1385, EUR: 0.1274, JPY: 21.35, HKD: 1.081,
  GBP: 0.1092, KRW: 191.2, THB: 4.78, SGD: 0.1856, AUD: 0.2115, CAD: 0.1952
};

let cache = { at: 0, rates: null, source: 'fallback' };
const CACHE_TTL = 30 * 60 * 1000;

async function loadRates() {
  if (cache.rates && Date.now() - cache.at < CACHE_TTL) return cache;
  try {
    const resp = await fetch(RATE_API, { signal: AbortSignal.timeout(3000) });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const json = await resp.json();
    if (json?.result === 'success' && json.rates) {
      cache = { at: Date.now(), rates: { ...FALLBACK, ...json.rates, CNY: 1 }, source: 'live' };
      return cache;
    }
    throw new Error('接口返回格式异常');
  } catch {
    cache = { at: Date.now(), rates: cache.rates || FALLBACK, source: 'fallback' };
    return cache;
  }
}

router.get('/', wrap(async (req, res) => {
  const base = String(req.query.base || 'CNY').toUpperCase();
  const wanted = String(req.query.symbols || 'USD,EUR,JPY,HKD,GBP,KRW,THB,SGD')
    .split(',').map((s) => s.trim().toUpperCase()).filter((s) => /^[A-Z]{3}$/.test(s)).slice(0, 12);

  const data = await loadRates();
  if (!data.rates[base]) fail(400, '不支持的基准币种');

  const rates = {};
  for (const code of wanted) {
    if (data.rates[code] && data.rates[base]) {
      rates[code] = Math.round((data.rates[code] / data.rates[base]) * 10000) / 10000;
    }
  }
  if (!Object.keys(rates).length) fail(400, '没有可用的目标币种');

  res.json({
    base,
    rates,
    source: data.source,
    note: data.source === 'live' ? '来自 open.er-api.com 实时接口' : '接口不可用，展示内置演示汇率',
    updatedAt: new Date(data.at || Date.now()).toISOString()
  });
}));

module.exports = router;