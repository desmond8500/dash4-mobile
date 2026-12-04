import { describe, expect, it } from 'vitest'
import type { Equipment } from '@dash4/shared'
import { canUseCachedPlan, equipmentMatches, serialFromCode, statusColor } from '../src/utils/sites'

const e = { id: 1, name: 'Enregistreur 16 voies', type: 'NVR', model: 'DS-7616', serial_number: 'SN-42', characteristics: [{ label: 'Adresse IP', value: '192.168.1.10' }] } as unknown as Equipment

describe('chantier sur le téléphone', () => {
  it('cherche un équipement par nom, type, n° de série ou caractéristique', () => {
    expect(equipmentMatches(e, 'enregistreur')).toBe(true)
    expect(equipmentMatches(e, '192.168.1.10')).toBe(true)
    expect(equipmentMatches(e, 'sn-42')).toBe(true)
    expect(equipmentMatches(e, 'caméra')).toBe(false)
    expect(equipmentMatches(e, '')).toBe(true)
  })

  it('colore l\'état des équipements', () => {
    expect(statusColor('faulty')).toBe('danger')
    expect(statusColor('commissioned')).toBe('success')
  })
})

describe('plans hors ligne', () => {
  it('relit le plan gardé s\'il est à jour ou s\'il n\'y a pas de réseau', () => {
    const cached = { updated_at: '2026-11-19T10:00:00Z' }
    expect(canUseCachedPlan(cached, { updated_at: '2026-11-19T10:00:00Z' }, true)).toBe(true)
    expect(canUseCachedPlan(cached, { updated_at: '2026-11-19T11:00:00Z' }, true)).toBe(false)
    expect(canUseCachedPlan(cached, { updated_at: '2026-11-19T11:00:00Z' }, false)).toBe(true)
    expect(canUseCachedPlan(null, { updated_at: null }, false)).toBe(false)
  })
})

describe('n° de série scanné', () => {
  it('garde le n° de série d’une étiquette à plusieurs champs, sinon tout le code', () => {
    expect(serialFromCode('FD1234567')).toBe('FD1234567')
    expect(serialFromCode('SN123456')).toBe('SN123456')
    expect(serialFromCode('MODEL:DS-2CD2143G2 SN:FD1234567 MAC:44:19')).toBe('FD1234567')
    expect(serialFromCode('Model DS-7608\nS/N: J98765432\nDate 2026')).toBe('J98765432')
    expect(serialFromCode('https://hik.example/check?model=X&sn=Q1W2E3')).toBe('Q1W2E3')
    expect(serialFromCode('Serial Number: AB-12/34')).toBe('AB-12/34')
    expect(serialFromCode('  \nLIGNE1\nLIGNE2')).toBe('LIGNE1')
    expect(serialFromCode('x'.repeat(300))).toHaveLength(255)
  })
})
