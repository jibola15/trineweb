import { api } from "./api.js";
import { ROLES } from "./constants.js";
import { css, dateTime, dialog, field, html, mount, pill, toast } from "./ui.js";

export async function usersPage(el, { reload }) {
  const { users } = await api("GET", "/users");
  mount(el, html`<div class="flex flex-wrap items-center justify-between gap-4 mb-2"><h1 class="font-title font-extrabold text-2xl text-title">Users</h1><button data-edit="" class="${css.primary}">Add user</button></div>
    <p class="text-gray-500 mb-6">Staff manage shipments. Administrators can also delete shipments and manage airlines, users and settings.</p>
    <div class="${css.card} overflow-x-auto"><table class="w-full"><thead class="border-b border-stroke"><tr>${["Name", "Email", "Role", "Last sign-in", "Access", ""].map((h) => html`<th class="${css.th}">${h}</th>`)}</tr></thead>
    <tbody class="divide-y divide-stroke">${users.map((u) => html`<tr><td class="${css.td} font-semibold text-title">${u.name}</td><td class="${css.td}">${u.email}</td><td class="${css.td}">${ROLES[u.role]}</td><td class="${css.td}">${dateTime(u.lastLoginAt)}</td>
      <td class="${css.td}">${u.isActive ? pill("Active", "green") : pill("Deactivated")}</td><td class="${css.td}"><button data-edit="${u.id}" class="${css.link}">Edit</button></td></tr>`)}</tbody></table></div>`);

  el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-edit]");
    if (!b) return;
    const u = users.find((x) => x.id === b.dataset.edit);
    dialog({
      title: u ? `Edit ${u.name}` : "Add user", submit: "Save user",
      body: [
        field({ name: "name", label: "Name", value: u?.name, required: true }),
        u ? html`<div class="text-sm self-end pb-2">${u.email}</div>` : field({ name: "email", label: "Email", type: "email", required: true }),
        field({ name: "role", label: "Role", type: "select", value: u?.role ?? "staff", options: Object.entries(ROLES) }),
        field({ name: "password", label: u ? "New password" : "Password", type: "password", required: !u, minlength: 12, autocomplete: "new-password", hint: u ? "Leave blank to keep the current one." : "At least 12 characters." }),
        u && field({ name: "isActive", label: "Can sign in", type: "checkbox", value: u.isActive, wide: true }),
      ],
      onSubmit: async ({ password, ...v }) => {
        await api(u ? "PUT" : "POST", u ? `/users/${u.id}` : "/users", password ? { ...v, password } : v);
        toast("User saved");
        reload();
      },
    });
  });
}
