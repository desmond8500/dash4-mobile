import { describe, expect, it } from 'vitest'
import type { AppNotification } from '@dash4/shared'
import { matchesNotificationFilter, notificationFamily } from '../src/utils/notifications'

const n = (over: Partial<AppNotification>) => ({ id: 'x', kind: 'misc', title: '', body: '', read_at: null, created_at: null, ...over }) as AppNotification

describe('centre de notifications', () => {
  it('range chaque notification dans sa famille', () => {
    expect(notificationFamily(n({ kind: 'comment.mention', comment_id: 3 }))).toBe('mentions')
    expect(notificationFamily(n({ kind: 'task.assigned', task_id: 2 }))).toBe('tasks')
    expect(notificationFamily(n({ kind: 'client_request.overdue', client_request_id: 5 }))).toBe('requests')
    expect(notificationFamily(n({ kind: 'vehicle.expiring', vehicle_id: 1 }))).toBe('other')
  })

  it('filtre par famille et par lecture', () => {
    const read = n({ kind: 'task.assigned', task_id: 1, read_at: '2026-12-12T08:00:00Z' })
    expect(matchesNotificationFilter(read, 'all')).toBe(true)
    expect(matchesNotificationFilter(read, 'unread')).toBe(false)
    expect(matchesNotificationFilter(read, 'tasks')).toBe(true)
    expect(matchesNotificationFilter(read, 'requests')).toBe(false)
  })
})
