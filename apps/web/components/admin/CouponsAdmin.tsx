"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CouponAdmin, CouponDiscountType, CouponInput, CouponUseAdmin } from "@career-copilot/types";
import { apiClient, ApiError } from "@/lib/api-client";
import { PRICING, allIn, money } from "@/lib/pricing";

export const COUPONS_ADMIN_KEY = ["coupons-admin"];

const rupees = (paise: number) => `₹${money(paise)}`;
const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "-";
const day = (ymd: string) =>
  new Date(`${ymd}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

// The API's rules, so the form can say what is wrong before saving: a
// coupon never takes the price to nothing (the user, 2026-12-11).
const MAX_PERCENT = 99;
const MAX_FLAT = PRICING.inr.base - 100;

/** What a customer pays in all with this discount, before it is saved. */
function totalWith(off: number): number {
  return allIn(PRICING.inr.base - off, PRICING.inrFeePercent, PRICING.gstPercent).total;
}

function offFor(type: CouponDiscountType, value: number): number {
  return type === "percent" ? Math.floor((PRICING.inr.base * value + 50) / 100) : value;
}

function discountLabel(c: Pick<CouponAdmin, "discount_type" | "discount_value" | "discount">): string {
  return c.discount_type === "percent"
    ? `${c.discount_value}% off (${rupees(c.discount)})`
    : `${rupees(c.discount_value)} off`;
}

function status(c: CouponAdmin): { label: string; tone: "on" | "off" } {
  if (!c.active) return { label: "Off", tone: "off" };
  if (c.expired) return { label: "Expired", tone: "off" };
  if (c.max_uses !== null && c.used >= c.max_uses) return { label: "Used up", tone: "off" };
  return { label: "Active", tone: "on" };
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : "Could not save. Try again.";
}

export function useCouponsAdmin() {
  return useQuery<CouponAdmin[]>({ queryKey: COUPONS_ADMIN_KEY, queryFn: () => apiClient.getCoupons(), retry: false });
}

/**
 * Coupons customers enter at checkout (the user, 2026-12-11): a name and
 * a code, a percentage or flat amount off Premium's price, and optional
 * limits (expiry date, total uses, once per account). Edit, switch off or
 * delete any of them; each shows how many used it and who.
 */
export function CouponsTab({ denied }: { denied: React.ReactNode }) {
  const { data, isLoading, error } = useCouponsAdmin();
  const [editing, setEditing] = useState<CouponAdmin | "new" | null>(null);
  if (error instanceof ApiError && error.status === 403) return <>{denied}</>;
  const active = data?.filter((c) => status(c).tone === "on").length ?? 0;

  return (
    <div className="flex flex-col gap-md">
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <p className="text-body-sm text-on-surface-variant">
          {isLoading
            ? "Loading..."
            : error
              ? "Coupons could not be loaded. Reload to try again."
              : `${data?.length ?? 0} coupons, ${active} usable now. Customers enter the code at checkout.`}
        </p>
        {editing === null && (
          <button
            onClick={() => setEditing("new")}
            className="px-md py-xs rounded-lg text-label-sm font-semibold text-on-primary bg-primary hover:opacity-90"
          >
            New coupon
          </button>
        )}
      </div>

      {editing === "new" && <CouponForm onDone={() => setEditing(null)} />}
      {data && data.length === 0 && editing === null && (
        <p className="text-body-sm text-on-surface-variant">No coupons yet.</p>
      )}
      {data?.map((c) =>
        editing !== null && editing !== "new" && editing.id === c.id ? (
          <CouponForm key={c.id} initial={c} onDone={() => setEditing(null)} />
        ) : (
          <CouponCard key={c.id} coupon={c} onEdit={() => setEditing(c)} editingOther={editing !== null} />
        ),
      )}
    </div>
  );
}

function CouponForm({ initial, onDone }: { initial?: CouponAdmin; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    name: initial?.name ?? "",
    code: initial?.code ?? "",
    type: (initial?.discount_type ?? "percent") as CouponDiscountType,
    // Percent as a whole number; flat in rupees as typed.
    value: initial ? (initial.discount_type === "percent" ? String(initial.discount_value) : money(initial.discount_value)) : "",
    expires: initial?.expires_on ?? "",
    maxUses: initial?.max_uses ? String(initial.max_uses) : "",
    once: initial?.once_per_account ?? true,
    active: initial?.active ?? true,
  });
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  const raw = Number(form.value);
  const value = form.type === "percent" ? raw : Math.round(raw * 100);
  const code = form.code.replace(/\s+/g, "").toUpperCase();
  const maxUses = form.maxUses.trim() ? Number(form.maxUses) : null;
  const problem = !form.name.trim()
    ? "Give the coupon a name."
    : !/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(code)
      ? "Code: 3 to 32 letters or digits; - and _ are allowed after the first."
      : !form.value.trim() || !Number.isFinite(raw) || value < 1
        ? "Enter the discount."
        : form.type === "percent" && (!Number.isInteger(raw) || raw > MAX_PERCENT)
          ? `A percentage discount is a whole number from 1 to ${MAX_PERCENT}.`
          : form.type === "flat" && value > MAX_FLAT
            ? `A flat discount is at most ${rupees(MAX_FLAT)}, so something is always paid.`
            : maxUses !== null && (!Number.isInteger(maxUses) || maxUses < 1)
              ? "Max uses is a whole number, 1 or more, or empty for no limit."
              : null;

  const save = useMutation({
    mutationFn: () => {
      const body: CouponInput = {
        name: form.name.trim(),
        code,
        discount_type: form.type,
        discount_value: value,
        active: form.active,
        expires_on: form.expires || null,
        max_uses: maxUses,
        once_per_account: form.once,
      };
      return initial ? apiClient.updateCoupon(initial.id, body) : apiClient.createCoupon(body);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: COUPONS_ADMIN_KEY });
      onDone();
    },
  });

  const off = problem ? null : offFor(form.type, value);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!problem) save.mutate();
      }}
      className="rounded-2xl border border-primary/40 bg-surface-container-lowest p-md flex flex-col gap-sm"
      aria-label={initial ? `Edit coupon ${initial.code}` : "New coupon"}
    >
      <h2 className="text-body-md font-semibold text-on-surface">{initial ? `Edit ${initial.code}` : "New coupon"}</h2>
      <div className="grid grid-cols-2 gap-sm">
        <Field label="Name">
          <input
            value={form.name}
            onChange={(e) => set({ name: e.target.value })}
            maxLength={80}
            placeholder="Launch offer"
            className={inputCls}
          />
        </Field>
        <Field label="Code">
          <input
            value={form.code}
            onChange={(e) => set({ code: e.target.value })}
            maxLength={32}
            placeholder="LAUNCH20"
            spellCheck={false}
            autoComplete="off"
            className={`${inputCls} uppercase font-mono`}
          />
        </Field>
        <Field label="Discount">
          <div className="flex gap-xs">
            <select
              value={form.type}
              onChange={(e) => set({ type: e.target.value as CouponDiscountType, value: "" })}
              aria-label="Discount type"
              className={`${inputCls} w-auto`}
            >
              <option value="percent">% off</option>
              <option value="flat">₹ off</option>
            </select>
            <input
              value={form.value}
              onChange={(e) => set({ value: e.target.value })}
              inputMode="decimal"
              aria-label={form.type === "percent" ? "Percent off" : "Rupees off"}
              placeholder={form.type === "percent" ? "20" : "100"}
              className={`${inputCls} min-w-0`}
            />
          </div>
        </Field>
        <Field label="Last day it works (optional)">
          <input type="date" value={form.expires} onChange={(e) => set({ expires: e.target.value })} className={inputCls} />
        </Field>
        <Field label="Max uses in all (optional)">
          <input
            value={form.maxUses}
            onChange={(e) => set({ maxUses: e.target.value })}
            inputMode="numeric"
            placeholder="No limit"
            className={inputCls}
          />
        </Field>
        <div className="flex flex-col justify-end gap-xs text-body-sm text-on-surface">
          <label className="flex items-center gap-xs">
            <input type="checkbox" checked={form.once} onChange={(e) => set({ once: e.target.checked })} />
            Once per account
          </label>
          <label className="flex items-center gap-xs">
            <input type="checkbox" checked={form.active} onChange={(e) => set({ active: e.target.checked })} />
            Switched on
          </label>
        </div>
      </div>

      <p className="text-label-sm text-on-surface-variant">
        {off !== null
          ? `Customers pay ${rupees(totalWith(off))} instead of ${rupees(PRICING.inr.total)}: ${rupees(off)} off the ${rupees(PRICING.inr.base)} price, then the ${PRICING.inrFeePercent}% fee and ${PRICING.gstPercent}% GST on the rest.`
          : problem}
      </p>
      {initial && initial.used > 0 && (
        <p className="text-label-sm text-on-surface-variant">
          Changes apply to checkouts from now on. The {initial.used} payments already made keep their discount.
        </p>
      )}
      {save.isError && (
        <p role="alert" className="text-label-sm text-error">
          {errorText(save.error)}
        </p>
      )}
      <div className="flex justify-end gap-xs">
        <button type="button" onClick={onDone} className={quietBtn}>
          Cancel
        </button>
        <button
          type="submit"
          disabled={problem !== null || save.isPending}
          className="px-md py-xs rounded-lg text-label-sm font-semibold text-on-primary bg-primary hover:opacity-90 disabled:opacity-40"
        >
          {initial ? "Save changes" : "Create coupon"}
        </button>
      </div>
    </form>
  );
}

function CouponCard({ coupon: c, onEdit, editingOther }: { coupon: CouponAdmin; onEdit: () => void; editingOther: boolean }) {
  const queryClient = useQueryClient();
  const [showUses, setShowUses] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: COUPONS_ADMIN_KEY });
  const toggle = useMutation({ mutationFn: () => apiClient.updateCoupon(c.id, { active: !c.active }), onSuccess: refresh });
  const remove = useMutation({ mutationFn: () => apiClient.deleteCoupon(c.id), onSuccess: refresh });
  const s = status(c);

  function confirmDelete() {
    const kept = c.used > 0 ? ` The ${c.used} payments made with it keep the code on their records and invoices.` : "";
    if (window.confirm(`Delete coupon ${c.code}? The code stops working at once.${kept}`)) remove.mutate();
  }

  return (
    <article
      aria-label={`Coupon ${c.code}`}
      className={`rounded-2xl border bg-surface-container-lowest p-md flex flex-col gap-xs ${
        s.tone === "on" ? "border-outline-variant/30" : "border-outline-variant/20 opacity-80"
      }`}
    >
      <div className="flex items-start justify-between gap-sm">
        <div className="min-w-0">
          <div className="text-body-md font-semibold text-on-surface break-words">{c.name}</div>
          <div className="font-mono text-body-sm text-on-surface break-all">{c.code}</div>
        </div>
        <span
          className={`shrink-0 rounded-full px-sm py-0.5 text-label-sm font-semibold ${
            s.tone === "on" ? "bg-primary/10 text-primary" : "bg-surface-container text-on-surface-variant"
          }`}
        >
          {s.label}
        </span>
      </div>
      <div className="text-body-sm text-on-surface">
        {discountLabel(c)}
        <span className="text-on-surface-variant"> · customers pay {rupees(totalWith(c.discount))}</span>
      </div>
      <div className="text-label-sm text-on-surface-variant">
        Used {c.used}
        {c.max_uses !== null && ` of ${c.max_uses}`}
        {c.refunded > 0 && ` (${c.refunded} refunded)`} · {c.once_per_account ? "Once per account" : "Any number of times per account"} ·{" "}
        {c.expires_on ? `${c.expired ? "Ended" : "Works until"} ${day(c.expires_on)}` : "No expiry"}
      </div>

      {(toggle.isError || remove.isError) && (
        <p role="alert" className="text-label-sm text-error">
          {errorText(toggle.error ?? remove.error)}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-xs">
        <button onClick={() => setShowUses((v) => !v)} aria-expanded={showUses} className={quietBtn}>
          {showUses ? "Hide who used it" : "Who used it"}
        </button>
        <button onClick={onEdit} disabled={editingOther} className={quietBtn}>
          Edit
        </button>
        <button onClick={() => toggle.mutate()} disabled={toggle.isPending} className={quietBtn}>
          {c.active ? "Switch off" : "Switch on"}
        </button>
        <button
          onClick={confirmDelete}
          disabled={remove.isPending}
          className="px-md py-xs rounded-lg text-label-sm font-semibold text-error border border-error/40 hover:bg-error/5 disabled:opacity-50"
        >
          Delete
        </button>
      </div>
      {showUses && <CouponUses couponId={c.id} />}
    </article>
  );
}

function CouponUses({ couponId }: { couponId: string }) {
  const { data, isLoading, isError } = useQuery<CouponUseAdmin[]>({
    queryKey: [...COUPONS_ADMIN_KEY, couponId, "uses"],
    queryFn: () => apiClient.getCouponUses(couponId),
    retry: false,
  });
  if (isLoading) return <p className="text-label-sm text-on-surface-variant">Loading...</p>;
  if (isError) return <p className="text-label-sm text-error">Could not load who used it.</p>;
  if (!data || data.length === 0) return <p className="text-label-sm text-on-surface-variant">Nobody has paid with it yet.</p>;
  // Rows, not a table: on a phone a table squeezed the email into broken
  // pieces. Customer on the left, money on the right, at every width.
  return (
    <ul className="flex flex-col border-t border-outline-variant/20" aria-label="Payments made with this coupon">
      {data.map((u) => (
        <li key={u.payment_id} className="flex items-start justify-between gap-sm py-xs border-b border-outline-variant/10 last:border-b-0">
          <div className="min-w-0">
            <div className="text-body-sm text-on-surface truncate" title={u.email ?? u.user_id}>
              {u.email ?? u.user_id}
            </div>
            <div className="text-label-sm text-on-surface-variant">
              {u.name && <>{u.name} · </>}
              {when(u.paid_at)}
              {u.mode !== "live" && " · test"}
            </div>
          </div>
          <div className="shrink-0 text-right tabular-nums">
            <div className="text-body-sm text-on-surface">{rupees(u.amount)} paid</div>
            <div className="text-label-sm text-on-surface-variant">
              {rupees(u.discount)} off
              {u.refunded_amount > 0 && <span className="text-error"> · {rupees(u.refunded_amount)} refunded</span>}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-label-sm text-on-surface-variant min-w-0">
      {label}
      {children}
    </label>
  );
}

const inputCls =
  "w-full rounded-lg border border-outline-variant/50 bg-surface px-sm py-xs text-body-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40";

const quietBtn =
  "px-md py-xs rounded-lg text-label-sm font-semibold text-on-surface-variant border border-outline-variant/40 hover:bg-surface-container disabled:opacity-50";
