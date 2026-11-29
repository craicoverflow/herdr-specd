// The comment side panel: selection and comment box, then the pending comments. Elements only.
import { div } from "gpui-kit";
import { v_flex, h_flex, Input } from "gpui-base";

const range = (lines) => (lines[0] === lines[1] ? `Line ${lines[0]}` : `Lines ${lines[0]}-${lines[1]}`);
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const box = (t, state) => div().w_full().rounded(6).border_1().border_color(t.input).bg(t.background).child(Input.new(state));
const link = (t, id, label, onClick, hoverColor) =>
  div().id(id).text_size(12).text_color(t.muted).cursor_pointer().hover((e) => e.text_color(hoverColor ?? t.foreground))
    .on_click((_e, cx) => onClick(cx)).child(label);

function selection({ t, sel, input }) {
  if (!sel) return div().text_size(13).text_color(t.muted).whitespace_normal().child("Select text in the document to comment on it.");
  if (!sel.ok) return div().text_size(13).text_color(t.blocked).whitespace_normal().child(sel.reason);
  return v_flex().gap(6)
    .child(div().text_size(13).font_semibold().child(range(sel.lines)))
    .child(div().text_size(12).text_color(t.muted).whitespace_normal().child(clip(sel.quote, 160)))
    .child(box(t, input))
    .child(div().text_size(11).text_color(t.dim).child("Enter adds the comment"));
}

function card({ t, c, i, editing, editInput, onJump, onEdit, onRemove }) {
  const head = h_flex().justify_between().gap(8)
    .child(div().id(`jump-${i}`).text_size(12).font_semibold().cursor_pointer().on_click((_e, cx) => onJump(i, cx)).child(range(c.lines)))
    .child(h_flex().gap(10)
      .child(link(t, `edit-${i}`, "edit", (cx) => onEdit(i, cx)))
      .child(link(t, `rm-${i}`, "remove", (cx) => onRemove(i, cx), t.blocked)));
  return v_flex().gap(4).p(8).rounded(6).bg(t.background).border_1().border_color(t.border)
    .child(head)
    .child(div().text_size(12).text_color(t.dim).whitespace_normal().child(`> ${clip(c.quote.split("\n")[0], 80)}`))
    .child(editing === i
      ? v_flex().gap(4).child(box(t, editInput)).child(div().text_size(11).text_color(t.dim).child("Enter saves"))
      : div().text_size(13).whitespace_normal().child(c.body));
}

function submitButton({ t, pending, status, submitting, onSubmit }) {
  const ok = pending.length > 0 && status === "review" && !submitting;
  const b = div().id("submit").w_full().py(6).rounded(6).text_size(13).font_semibold().text_center()
    .bg(ok ? t.accent : t.border).text_color(ok ? t.background : t.dim);
  const label = submitting ? "Submitting…" : `Submit ${pending.length} comment${pending.length === 1 ? "" : "s"}`;
  return (ok ? b.cursor_pointer().on_click((_e, cx) => onSubmit(cx)) : b).child(label);
}

function approveButton({ t, approveBlock, approving, onApprove, approveLabel }) {
  const ok = !approveBlock && !approving;
  const b = div().id("approve").w_full().py(6).rounded(6).text_size(13).font_semibold().text_center()
    .bg(ok ? t.accent : t.border).text_color(ok ? t.background : t.dim);
  const button = (ok ? b.cursor_pointer().on_click((_e, cx) => onApprove(cx)) : b).child(approving ? "Approving…" : approveLabel ?? "Approve spec");
  return v_flex().gap(4).child(button)
    .children(approveBlock ? [div().text_size(11).text_color(t.muted).whitespace_normal().child(approveBlock)] : []);
}

// Who owns this phase, and the pick list when Submit (or the Owner link) asks: a heading per space
// group, the selected row marked, a primary "Send to <space> · <tab>", and for another space a
// one-line confirmation first.
export function ownerBlock({ t, owner }) {
  const row = (id, text, selected, onClick) => div().id(id).w_full().py(4).px(8).rounded(6).border_1().border_color(selected ? t.accent : t.border).text_size(12)
    .bg(selected ? t.background : t.surface).cursor_pointer().hover((e) => e.bg(t.background)).on_click((_e, cx) => onClick(cx)).child(text);
  const heading = (s) => div().text_size(11).font_semibold().text_color(t.dim).child(s.toUpperCase());
  const button = (id, text, onClick, primary = true) => div().id(id).w_full().py(6).rounded(6).text_size(13).font_semibold().text_center()
    .bg(primary ? t.accent : t.border).text_color(primary ? t.background : t.foreground).cursor_pointer().on_click((_e, cx) => onClick(cx)).child(text);
  if (!owner.pick) {
    return h_flex().gap(8).child(div().text_size(12).text_color(t.muted).child(`Owner: ${owner.label}`)).child(link(t, "owner-set", "set", owner.onOpen));
  }
  const { choices, selected, confirm, resume } = owner.pick;
  const chosen = choices.find((c) => c.terminal === selected);
  const rows = [];
  choices.forEach((c, i) => {
    if (c.group && c.group !== choices[i - 1]?.group) rows.push(heading(c.group));
    rows.push(row(`owner-${i}`, c.label, c.terminal === selected, (cx) => owner.onSelect(c, cx)));
  });
  const action = chosen ? `${resume ? "Send to" : "Set owner to"} ${chosen.where}` : "Pick an agent";
  const go = chosen
    ? button("owner-send", action, owner.onSend)
    : div().id("owner-send").w_full().py(6).rounded(6).text_size(13).font_semibold().text_center().bg(t.border).text_color(t.dim).child(action);
  return v_flex().gap(4)
    .child(div().text_size(12).text_color(t.muted).whitespace_normal().child(owner.pick.title ?? (resume ? "Send this review to which agent?" : "Which agent owns this document?")))
    .children(rows)
    .children(confirm && chosen ? [div().text_size(12).text_color(t.working).whitespace_normal().child(`${chosen.where} is in another space. ${resume ? "Send there?" : "Make it the owner?"}`)] : [])
    .child(confirm && chosen ? h_flex().gap(8).child(button("owner-confirm", resume ? "Yes, send" : "Yes", (cx) => owner.onPick(chosen, cx))).child(button("owner-back", "Cancel", owner.onUnconfirm, false)) : go)
    .children(resume ? [row("owner-new", "Start a new agent", false, owner.onNew)] : [])
    .child(link(t, "owner-cancel", "cancel", owner.onCancel));
}

const STATUS = { anchored: "anchored", moved: "moved?", outdated: "outdated" };

// Last round's comments, read-only, each with where it landed in the current file.
function lastRoundCard({ t, c, i }) {
  const color = c.status === "outdated" ? t.blocked : c.status === "moved" ? t.working : t.muted;
  return v_flex().gap(4).p(8).rounded(6).border_1().border_color(t.border)
    .child(h_flex().justify_between().gap(8)
      .child(div().text_size(12).font_semibold().text_color(t.muted).child(c.status === "outdated" ? `Was ${range(c.lines)}` : range(c.lines)))
      .child(div().id(`last-${i}`).text_size(11).font_semibold().text_color(color).child(STATUS[c.status])))
    .child(div().text_size(12).text_color(t.dim).whitespace_normal().child(`> ${clip(c.quote.split("\n")[0], 80)}`))
    .child(div().text_size(13).text_color(t.muted).whitespace_normal().child(c.body));
}

export function sidePanel(p) {
  const { t, pending, error } = p;
  const label = (s) => div().text_size(11).font_semibold().text_color(t.dim).child(s.toUpperCase());
  // Narrow: under the document, full width, capped so the document keeps most of the height.
  const frame = p.narrow
    ? v_flex().id("side").w_full().min_w(0).flex_none().max_h(260).overflow_y_scrollbar().border_t_1().p(12)
    : v_flex().id("side").w(300).flex_none().h_full().overflow_y_scrollbar().border_l_1().p(14);
  return frame.border_color(t.border).bg(t.surface).gap(12)
    .child(label("Selection"))
    .child(selection({ t, sel: p.sel, input: p.input }))
    .child(label(`Pending comments · ${pending.length}`))
    .children(pending.length ? pending.map((c, i) => card({ ...p, c, i })) : [div().text_size(13).text_color(t.muted).child("None yet.")])
    .children(p.changes?.comments.length ? [label(`Last round · ${p.changes.comments.length}`)] : [])
    .children((p.changes?.comments ?? []).map((c, i) => lastRoundCard({ t, c, i })))
    .children(p.owner ? [ownerBlock(p)] : [])
    .children(pending.length || p.submitting ? [submitButton(p)] : [])
    .children(p.onApprove ? [approveButton(p)] : [])
    .children(error ? [div().text_size(12).text_color(t.blocked).whitespace_normal().child(error)] : []);
}
