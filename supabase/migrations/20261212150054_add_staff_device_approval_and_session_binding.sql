create table if not exists public.vms_staff_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  device_hash text not null,
  device_label text not null default 'Android device',
  status text not null default 'pending' check (status in ('pending','approved','revoked')),
  active_session_id uuid,
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  last_seen_at timestamptz,
  unique (user_id, device_hash)
);
create index if not exists vms_staff_devices_user_status_idx
  on public.vms_staff_devices(user_id, status);

alter table public.vms_staff_devices enable row level security;
revoke all on table public.vms_staff_devices from anon, authenticated;
grant all on table public.vms_staff_devices to service_role;

create or replace function private.current_device_authorized()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.active = true
      and (
        p.role = 'admin'
        or exists (
          select 1
          from public.vms_staff_devices d
          where d.user_id = p.id
            and d.status = 'approved'
            and d.active_session_id::text = ((select auth.jwt()) ->> 'session_id')
        )
      )
  );
$$;
revoke all on function private.current_device_authorized() from public, anon;
grant execute on function private.current_device_authorized() to authenticated;

drop policy if exists "profile read self or admin" on public.profiles;
create policy "profile read self or admin" on public.profiles
for select to authenticated
using (
  private.current_device_authorized()
  and (id = (select auth.uid()) or private.current_user_role() = 'admin')
);

drop policy if exists "records read own admin or same hospital vaccine" on public.vms_records;
create policy "records read own admin or same hospital vaccine" on public.vms_records
for select to authenticated
using (
  private.current_device_authorized()
  and (
    private.current_user_role() = 'admin'
    or created_by = (select auth.uid())
    or (
      private.current_user_role() = 'staff'
      and kind = any (array['vaccine','vaccination'])
      and cvd = (select private.current_user_cvd())
    )
    or (
      private.current_user_role() = 'staff'
      and kind = 'medicine_stock'
      and cvd = (select private.current_user_cvd())
    )
  )
);

drop policy if exists "staff insert own assigned cvd" on public.vms_records;
create policy "staff insert own assigned cvd" on public.vms_records
for insert to authenticated
with check (
  private.current_device_authorized()
  and created_by = (select auth.uid())
  and (
    private.current_user_role() = 'admin'
    or (
      private.current_user_role() = 'staff'
      and cvd = (select private.current_user_cvd())
      and (
        kind = 'diary'
        or (data ->> 'staff') = (select private.current_user_staff_name())
      )
      and (
        kind <> 'inspection'
        or (
          coalesce(data ->> 'letterApproved', 'false') = 'false'
          and created_at >= now() - interval '5 minutes'
          and created_at <= now() + interval '1 minute'
        )
      )
    )
  )
);

drop policy if exists "records update admin or staff own" on public.vms_records;
create policy "records update admin or staff own" on public.vms_records
for update to authenticated
using (
  private.current_device_authorized()
  and (
    private.current_user_role() = 'admin'
    or (
      private.current_user_role() = 'staff'
      and kind <> 'inspection'
      and created_by = (select auth.uid())
      and cvd = (select private.current_user_cvd())
      and (
        kind = 'diary'
        or (data ->> 'staff') = (select private.current_user_staff_name())
      )
    )
  )
)
with check (
  private.current_device_authorized()
  and (
    private.current_user_role() = 'admin'
    or (
      private.current_user_role() = 'staff'
      and kind <> 'inspection'
      and created_by = (select auth.uid())
      and cvd = (select private.current_user_cvd())
      and (
        kind = 'diary'
        or (data ->> 'staff') = (select private.current_user_staff_name())
      )
    )
  )
);

drop policy if exists "records delete admin or staff own" on public.vms_records;
create policy "records delete admin or staff own" on public.vms_records
for delete to authenticated
using (
  private.current_device_authorized()
  and (
    private.current_user_role() = 'admin'
    or (
      private.current_user_role() = 'staff'
      and created_by = (select auth.uid())
      and cvd = (select private.current_user_cvd())
      and (
        ((kind = any (array['vaccine','inspection'])) and created_at >= now() - interval '1 hour')
        or kind <> all (array['vaccine','inspection'])
      )
    )
  )
);

drop policy if exists "vms settings read authenticated" on public.vms_settings;
create policy "vms settings read authenticated" on public.vms_settings
for select to authenticated
using (private.current_device_authorized());
