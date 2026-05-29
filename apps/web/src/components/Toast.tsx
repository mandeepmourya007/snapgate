import { useEffect, useState } from 'react'

interface ToastProps {
  message: string
  onClose: () => void
}

export function Toast({ message, onClose }: ToastProps) {
  const [visible, setVisible] = useState(true)

  useEffect(() => {
    const t = setTimeout(() => { setVisible(false); setTimeout(onClose, 300) }, 4000)
    return () => clearTimeout(t)
  }, [onClose])

  return (
    <div
      className={`fixed bottom-6 right-6 z-50 flex items-center gap-3 rounded-xl bg-white border border-gray-200 shadow-xl px-5 py-3.5 transition-all duration-300 ${
        visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'
      }`}
    >
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-green-100 text-green-600 text-sm">✓</span>
      <p className="text-sm font-medium text-gray-800">{message}</p>
      <button onClick={() => { setVisible(false); setTimeout(onClose, 300) }} className="ml-2 text-gray-400 hover:text-gray-600 text-lg leading-none">×</button>
    </div>
  )
}
