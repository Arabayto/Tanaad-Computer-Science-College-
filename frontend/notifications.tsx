import { useSyncExternalStore } from 'react'
const colors = { success: 'bg-emerald-600', error: 'bg-rose-600', info: 'bg-blue-700' }
type Notice = { id: number; message: string; type: keyof typeof colors }
let nextId = 0
let items: Notice[] = []
const subscribers = new Set<() => void>()
function subscribe(listener: () => void) {
  subscribers.add(listener)
  return () => {
    subscribers.delete(listener)
  }
}
function publish(next: Notice[]) {
  items = next
  subscribers.forEach((listener) => listener())
}
export function showToast(message: string, type: Notice['type'] = 'info') {
  const id = ++nextId
  publish([...items, { message, type, id }])
  setTimeout(() => publish(items.filter((item) => item.id !== id)), 4500)
}
export function Notifications() {
  const notices = useSyncExternalStore(subscribe, () => items)
  return notices.map(({ message, type, id }) => (
    <div
      key={id}
      role={type === 'error' ? 'alert' : 'status'}
      className={colors[type] + ' text-sm font-semibold px-4 py-3 pointer-events-auto'}
    >
      {message}
    </div>
  ))
}
