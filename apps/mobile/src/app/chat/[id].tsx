// Ride chat between the passenger and the driver (spec §13/§14). New messages arrive over the socket.
import { useQuery } from '@tanstack/react-query'
import { useLocalSearchParams } from 'expo-router'
import { useRef, useState, type ComponentRef } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native'
import { Button, Screen, Txt } from '../../components/ui/index.ts'
import { ApiFailure } from '../../lib/api/http.ts'
import { api, keys, queryClient } from '../../lib/app.ts'
import { errorMessage } from '../../lib/errors.ts'
import { appendMessage } from '../../lib/live/patches.ts'
import { useColors, useT } from '../../lib/theme.ts'
import type { MessageOut } from '@todago/contracts'

export default function Chat() {
  const t = useT()
  const c = useColors()
  const { id } = useLocalSearchParams<{ id: string }>()
  const msgs = useQuery({ queryKey: keys.messages(id), queryFn: async () => ({ items: (await api.messages(id)).items.slice().reverse() }) })
  const ride = useQuery({ queryKey: keys.booking(id), queryFn: () => api.booking(id) })
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null)
  // Messages carry who sent them; "mine" is the side this phone is on.
  const mine: MessageOut['from'] = ride.data?.booking.driver ? 'passenger' : 'driver'

  const send = async () => {
    setBusy(true)
    setError(null)
    try {
      const { message } = await api.send(id, text.trim())
      queryClient.setQueryData<{ items: MessageOut[] }>(keys.messages(id), (old) => ({ items: appendMessage(old?.items, message) }))
      setText('')
    } catch (err) {
      setError(errorMessage(err instanceof ApiFailure ? err.code : 'unknown'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen title={t('chat.title')} back scroll={false}>
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView ref={scroll} className="flex-1" contentContainerClassName="gap-2 py-2" onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}>
          {(msgs.data?.items ?? []).map((m) => (
            <View key={m.id} className={`max-w-[80%] rounded-2xl px-4 py-2 ${m.from === mine ? 'self-end bg-primary' : 'self-start bg-surface'}`}>
              <Txt tone={m.from === mine ? 'onPrimary' : 'ink'}>{m.text}</Txt>
            </View>
          ))}
        </ScrollView>
        {error ? <Txt tone="error">{error}</Txt> : null}
        <View className="flex-row items-end gap-2 pb-2">
          <TextInput
            testID="chat-input"
            accessibilityLabel={t('chat.hint')}
            placeholder={t('chat.hint')}
            placeholderTextColor={c.muted}
            value={text}
            onChangeText={setText}
            maxLength={1000}
            multiline
            className="max-h-32 min-h-[48px] flex-1 rounded-xl border border-line bg-bg px-4 py-3 font-body text-body text-ink"
          />
          <Button testID="chat-send" label={t('app.send')} onPress={send} disabled={!text.trim()} loading={busy} />
        </View>
      </KeyboardAvoidingView>
    </Screen>
  )
}
