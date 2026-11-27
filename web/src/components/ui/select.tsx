import { Check, ChevronDown, Hash } from 'lucide-react'
import { Select as S } from 'radix-ui'
import type { ReactNode } from 'react'
import type { ChannelInfo } from '@/lib/api'
import { cn } from '@/lib/utils'

const NONE = '__none__'

export function Select({ value, onChange, placeholder, children, className, disabled, id }: { value: string | null; onChange: (v: string | null) => void; placeholder: string; children: ReactNode; className?: string; disabled?: boolean; id?: string }) {
  return (
    <S.Root value={value ?? NONE} onValueChange={(v) => onChange(v === NONE ? null : v)} disabled={disabled}>
      <S.Trigger id={id} className={cn('flex h-10 w-full items-center justify-between gap-2 rounded-xl border border-input bg-background/60 px-3 text-sm outline-none transition focus:border-primary/60 focus:ring-4 focus:ring-primary/15 data-[placeholder]:text-muted-foreground disabled:opacity-60', className)}>
        <S.Value placeholder={placeholder} />
        <S.Icon><ChevronDown className="size-4 text-muted-foreground" /></S.Icon>
      </S.Trigger>
      <S.Portal>
        <S.Content position="popper" sideOffset={6} className="z-50 max-h-80 w-[var(--radix-select-trigger-width)] overflow-hidden rounded-xl border bg-popover shadow-xl data-[state=open]:animate-in data-[state=open]:fade-in-0">
          <S.Viewport className="p-1">{children}</S.Viewport>
        </S.Content>
      </S.Portal>
    </S.Root>
  )
}

export function Option({ value, children, className }: { value: string | null; children: ReactNode; className?: string }) {
  return (
    <S.Item value={value ?? NONE} className={cn('relative flex cursor-pointer select-none items-center gap-2 rounded-lg py-2 pl-2.5 pr-8 text-sm outline-none data-[highlighted]:bg-muted', className)}>
      <S.ItemText>{children}</S.ItemText>
      <S.ItemIndicator className="absolute right-2.5"><Check className="size-4 text-primary" /></S.ItemIndicator>
    </S.Item>
  )
}

export const OptionGroup = ({ label, children }: { label: string; children: ReactNode }) => (
  <S.Group><S.Label className="px-2.5 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{label}</S.Label>{children}</S.Group>
)

/** Pick a text channel, grouped by category, or none. */
export function ChannelSelect({ value, onChange, channels, categories, none, id }: { value: string | null; onChange: (v: string | null) => void; channels: ChannelInfo[]; categories: { id: string; name: string }[]; none?: string; id?: string }) {
  const groups = [{ id: null as string | null, name: 'No category' }, ...categories].map((c) => ({ ...c, items: channels.filter((x) => x.parent_id === c.id).sort((a, b) => a.position - b.position) })).filter((g) => g.items.length)
  return (
    <Select id={id} value={value} onChange={onChange} placeholder={none ?? 'Pick a channel'}>
      {none && <Option value={null}><span className="text-muted-foreground">{none}</span></Option>}
      {groups.map((g) => (
        <OptionGroup key={g.id ?? 'none'} label={g.name}>
          {g.items.map((c) => <Option key={c.id} value={c.id}><span className="flex items-center gap-1.5"><Hash className="size-3.5 text-muted-foreground" />{c.name}</span></Option>)}
        </OptionGroup>
      ))}
    </Select>
  )
}
