window.__ModuleLoader__.load({
	id: "@local/dsh-session-dustbin",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
	Object.defineProperties(exports, {
		__esModule: { value: true },
		[Symbol.toStringTag]: { value: "Module" }
	});
	let react = require("react");
	let _deepseek_ai_dsh_client_ui_primitives = require("@deepseek-ai/dsh-client-ui-primitives");
	let react_dom_client = require("react-dom/client");
	let react_jsx_runtime = require("react/jsx-runtime");
	//#region src/client/locales.ts
	/**
	* Locale dictionaries for dsh-session-dustbin (zh / en).
	*
	* Templates use `{name}` placeholders interpolated by {@link format}.
	* @module dsh-session-dustbin/client/locales
	*/
	/** Chinese copy (the source of truth for the key set). */
	const zh = {
		"card.title": "会话纸篓",
		"card.description": "管理已归档会话：只读头帧，删除即永久清除本地数据。",
		"card.loading": "正在读取会话头帧…",
		"card.empty": "没有已归档的会话。",
		"card.refresh": "刷新",
		"card.archivedCount": "已归档 {n}",
		"card.orphanHint": "另有 {n} 条归档标记已无对应数据（重启 DSH 后自动清理）。",
		"card.bridgeUnavailable": "宿主桥未就绪（插件未加载或非本机访问）。",
		"card.loadFailed": "读取失败：{message}",
		"card.injectionActive": "左侧会话菜单注入已生效（已注入 {n} 次）。",
		"card.injectionIdle": "左侧会话菜单注入待命中：打开任意会话行的「⋯」菜单即可看到「删除会话」。",
		"row.workspace": "工作区 {name}",
		"row.shortId": "ID {id}",
		"row.unknownTime": "时间未知",
		"time.justNow": "刚刚",
		"time.minutes": "{n} 分钟前",
		"time.hours": "{n} 小时前",
		"time.days": "{n} 天前",
		"action.delete": "删除会话",
		"action.deleting": "正在删除…",
		"action.deleted": "已删除。",
		"action.deleteFailed": "删除失败：{message}",
		"action.locateFailed": "无法定位该会话，请到「设置 → 插件 → 会话纸篓」中删除。",
		"confirm.title": "删除会话",
		"confirm.body": "将永久删除「{name}」：先归档（侧边栏立即收走该行），随后删除本地会话目录与头帧缓存。此操作不可恢复。",
		"confirm.ack": "我了解这会永久删除，且无法恢复",
		"confirm.cancel": "取消",
		"confirm.confirm": "删除",
		"menu.item": "删除会话",
		"menu.confirmBody": "确定永久删除「{name}」吗？其对话记录与本地文件将一并清除，且不可恢复。"
	};
	/** English copy. */
	const en = {
		"card.title": "Session Dustbin",
		"card.description": "Manage archived sessions: head-frame only; deleting removes local data for good.",
		"card.loading": "Reading session head frames…",
		"card.empty": "No archived sessions.",
		"card.refresh": "Refresh",
		"card.archivedCount": "{n} archived",
		"card.orphanHint": "{n} archive marker(s) have no data left (cleaned up on the next DSH start).",
		"card.bridgeUnavailable": "Host bridge unavailable (plugin not loaded, or not a loopback browser).",
		"card.loadFailed": "Load failed: {message}",
		"card.injectionActive": "Sidebar menu injection active ({n} injected).",
		"card.injectionIdle": "Sidebar menu injection waiting: open any session row's \"⋯\" menu to see \"Delete session\".",
		"row.workspace": "Workspace {name}",
		"row.shortId": "ID {id}",
		"row.unknownTime": "unknown time",
		"time.justNow": "just now",
		"time.minutes": "{n} min ago",
		"time.hours": "{n} h ago",
		"time.days": "{n} d ago",
		"action.delete": "Delete session",
		"action.deleting": "Deleting…",
		"action.deleted": "Deleted.",
		"action.deleteFailed": "Delete failed: {message}",
		"action.locateFailed": "Could not locate that session; delete it from Settings → Plugins → Session Dustbin.",
		"confirm.title": "Delete session",
		"confirm.body": "Permanently delete \"{name}\": it is archived first (the sidebar drops the row immediately), then the local session directory and head-frame cache are removed. This cannot be undone.",
		"confirm.ack": "I understand this is permanent and cannot be undone",
		"confirm.cancel": "Cancel",
		"confirm.confirm": "Delete",
		"menu.item": "Delete session",
		"menu.confirmBody": "Permanently delete \"{name}\"? Its conversation log and local files are removed and cannot be recovered."
	};
	/** Interpolate `{name}` placeholders (the platform's t() is not relied on). */
	function format(template, values = {}) {
		return template.replace(/\{(\w+)\}/g, (match, key) => {
			const value = values[key];
			return value === void 0 ? match : String(value);
		});
	}
	/**
	* Build a copy helper from a dictionary resolver.
	* @param resolve - returns the dictionary for the active language.
	* @returns the copy bundle used by the card and the menu injector.
	*/
	function makeCopy(resolve) {
		const raw = (key) => resolve()[key] ?? zh[key];
		return {
			raw,
			t: (key, values) => format(raw(key), values)
		};
	}
	//#endregion
	//#region src/client/protocol.ts
	/** Loopback bridge routes (host: lib/routes.js). */
	const DUSTBIN_API = {
		ping: "/api/dsh-session-dustbin/ping",
		list: "/api/dsh-session-dustbin/sessions/list",
		delete: "/api/dsh-session-dustbin/sessions/delete"
	};
	//#endregion
	//#region src/client/sidebar-menu.tsx
	/**
	* Left-sidebar session-menu injection: adds 「删除会话」 next to the platform's
	* 重命名 / 分支会话 / 归档会话 items.
	*
	* Why DOM injection: the session-row menu is a hard-coded array inside
	* `@deepseek-ai/dsh-client-ui-workspace` with no slot and no delete RPC, so an
	* external plugin cannot register an item. The platform's Menu primitive does
	* publish a stable DOM contract, which this module targets:
	*
	*   portal list      → div[role="menu"] (top level; submenus live inside
	*                      div[class*="itemWrap"] and are skipped)
	*   item viewport    → div[role="presentation"]  (the scroll body)
	*   one item         → div[class*="itemWrap"] > button[role="menuitem"]
	*                      > span[class*="itemIcon"] + span[class*="itemLabel"]
	*   the acting row   → [role="treeitem"][class*="menuOpen"]  (only the row
	*                      whose menu is open carries the menuOpen class)
	*
	* The injected item is a deep clone of the LAST platform item (归档会话), so it
	* inherits the exact layout/hover styling; only the label, icon, colour and
	* click handler change.
	*
	* @module dsh-session-dustbin/client/sidebar-menu
	*/
	/** Marker attribute on the injected menu item (idempotence + debugging). */
	const INJECTED_ATTR = "data-dsh-session-dustbin";
	/**
	* The platform's own `IconTrashOutline16` markup (same path data as
	* `@deepseek-ai/dsh-client-ui-primitives`), so the injected item's icon is
	* pixel-identical to every other menu icon instead of a hand-drawn lookalike.
	*/
	const TRASH_SVG = "<svg width=\"16\" height=\"16\" viewBox=\"0 0 16 16\" fill=\"none\" xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M14.4782 4.84067L14.2138 10.1152C14.1102 12.1872 14.067 13.0115 13.3866 13.9607C13.1044 14.3546 12.7498 14.6912 12.3424 14.9535C11.8239 15.2872 11.2415 15.4316 10.5585 15.4998C9.88727 15.5668 9.04946 15.5656 7.99998 15.5656C6.95051 15.5656 6.1127 15.5668 5.44142 15.4998C4.75851 15.4316 4.17602 15.2872 3.65753 14.9535C3.25012 14.6912 2.89559 14.3546 2.61332 13.9607C1.93296 13.0115 1.88979 12.1872 1.78619 10.1152L1.52179 4.84067L2.89006 4.77277L3.15343 10.0463C3.26221 12.2218 3.32452 12.6015 3.72646 13.1624C3.90825 13.4161 4.13686 13.6334 4.39927 13.8023C4.66204 13.9714 5.00263 14.0792 5.57825 14.1367C6.16562 14.1953 6.92298 14.1963 7.99998 14.1963C9.07699 14.1963 9.83434 14.1953 10.4217 14.1367C10.9973 14.0792 11.3379 13.9714 11.6007 13.8023C11.8631 13.6334 12.0917 13.4161 12.2735 13.1624C12.6755 12.6015 12.7378 12.2218 12.8465 10.0463L13.1099 4.77277L14.4782 4.84067ZM5.43011 6.22849H6.7994V11.3909H5.43011V6.22849ZM9.20056 6.22849H10.5699V11.3909H9.20056V6.22849ZM8.53597 0.434431C9.17976 0.434431 9.6522 0.426926 10.0966 0.571258C10.2357 0.616451 10.3717 0.672554 10.502 0.738948C10.9182 0.951107 11.2464 1.29099 11.7015 1.74612L12.4978 2.54136H15.3742V3.91169H0.625732V2.54136H3.50218L4.29845 1.74612C4.75358 1.29099 5.08174 0.951107 5.49801 0.738948C5.62831 0.672554 5.76425 0.616451 5.90334 0.571258C6.34776 0.426926 6.82021 0.434431 7.46399 0.434431H8.53597ZM7.46399 1.80476C6.73208 1.80476 6.51641 1.81187 6.32617 1.87369C6.25545 1.89667 6.18668 1.92533 6.12041 1.95907C5.96398 2.03878 5.82348 2.16253 5.44142 2.54136H10.5585C10.1765 2.16253 10.036 2.03878 9.87955 1.95907C9.81329 1.92533 9.74452 1.89667 9.6738 1.87369C9.48356 1.81187 9.26789 1.80476 8.53597 1.80476H7.46399Z\" fill=\"currentColor\"/></svg>";
	/**
	* Platform `Menu.module.css` `.danger` rules, re-expressed for our cloned
	* button (we cannot borrow the hashed class). Specificity beats
	* `.item:hover:not(:disabled)` so the danger hover fill actually wins.
	*/
	const DANGER_STYLE_ID = "dsh-session-dustbin-menu-danger";
	const DANGER_CSS = `button[${INJECTED_ATTR}]:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover-danger);}`;
	/** Inject the danger-hover rule once. */
	function ensureDangerStyle() {
		if (typeof document === "undefined") return;
		if (document.querySelector(`style[data-dsh-session-dustbin-css="${DANGER_STYLE_ID}"]`) !== null) return;
		const tag = document.createElement("style");
		tag.dataset.dshSessionDustbinCss = DANGER_STYLE_ID;
		tag.textContent = DANGER_CSS;
		document.head.appendChild(tag);
	}
	/** Shared status snapshot (mutated in place so React readers stay live). */
	const menuInjectionStatus = {
		observed: 0,
		injected: 0,
		lastError: ""
	};
	/** Item buttons inside a menu list. */
	function menuButtons(scope) {
		return Array.from(scope.querySelectorAll("button[role=\"menuitem\"]"));
	}
	/** The session row whose menu is currently open (only it carries menuOpen). */
	function openSessionRow() {
		return document.querySelector("[role=\"treeitem\"][class*=\"menuOpen\"]");
	}
	/** Row title captured at injection time (the row DOM carries no session id). */
	function rowTitle(row) {
		return row?.querySelector("[class*=\"title\"]")?.textContent?.trim() ?? "";
	}
	/**
	* Whether a top-level menu belongs to a session row.
	* Requires the open session row plus the platform's own rename + archive/fork
	* entries, so workspace/group menus (which also use the same primitive) are
	* never touched.
	*/
	function isSessionMenu(root) {
		if (root.closest("[class*=\"itemWrap\"]") !== null) return false;
		if (openSessionRow() === null) return false;
		const labels = menuButtons(root).map((button) => (button.textContent ?? "").trim());
		if (labels.length < 2) return false;
		const hasRename = labels.some((label) => /重命名|Rename/i.test(label));
		const hasArchiveOrFork = labels.some((label) => /归档|Archive|分支|分叉|Fork/i.test(label));
		return hasRename && hasArchiveOrFork;
	}
	/** The scroll body holding the items (portal menus render it as presentation). */
	function itemViewport(root) {
		const declared = Array.from(root.querySelectorAll("div[role=\"presentation\"]")).find((candidate) => menuButtons(candidate).length > 0);
		if (declared !== void 0) return declared;
		const buttons = menuButtons(root);
		const first = buttons[0];
		if (first === void 0) return null;
		let node = first.parentElement;
		while (node !== null && node !== root && menuButtons(node).length === buttons.length) {
			if (node.parentElement === null || menuButtons(node.parentElement).length !== buttons.length) return node;
			node = node.parentElement;
		}
		return node === root ? root : node;
	}
	/** Deepest leaf span carrying text — fallback when itemLabel is not findable. */
	function leafTextSpan(button) {
		const spans = Array.from(button.querySelectorAll("span")).filter((span) => span.children.length === 0 && (span.textContent ?? "").trim() !== "");
		return spans.length === 0 ? null : spans[spans.length - 1];
	}
	/** Close the open menu the way the primitive expects (document Escape). */
	function closeMenu() {
		document.dispatchEvent(new KeyboardEvent("keydown", {
			key: "Escape",
			bubbles: true
		}));
	}
	/**
	* Pick the copy bundle for the language the platform menu is rendered in.
	* The injected item lives outside the slot/locale props plumbing, so the
	* active language is read from the platform's own labels (the dictionary set
	* ships both languages; the platform only renders zh or en).
	* @param labels - platform menu item labels already in the DOM.
	* @returns zh copy for a CJK menu, en copy otherwise.
	*/
	function copyForLabels(labels) {
		const cjk = labels.some((label) => /[\u3400-\u9fff]/.test(label));
		return makeCopy(() => cjk ? zh : en);
	}
	/** Resolve the acting session id by its row title through the list bridge. */
	async function resolveSessionId(fetchFn, title) {
		if (title === "") return void 0;
		const response = await fetchFn(DUSTBIN_API.list, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: "{}"
		});
		if (response.ok !== true) return void 0;
		const body = await response.json();
		if (body.ok !== true) return void 0;
		const sessions = body.sessions ?? [];
		const exact = sessions.find((session) => session.title === title);
		if (exact !== void 0) return exact.id;
		const prefix = title.slice(0, 20);
		return sessions.find((session) => session.title.startsWith(prefix))?.id;
	}
	/** POST the delete; returns '' on success or a human-readable failure. */
	async function performDelete(fetchFn, sessionId) {
		try {
			const response = await fetchFn(DUSTBIN_API.delete, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ sessionId })
			});
			if (response.ok !== true) return `HTTP ${response.status}`;
			const body = await response.json();
			if (body.ok !== true) return body.message ?? "delete failed";
			return "";
		} catch (error) {
			return error instanceof Error ? error.message : String(error);
		}
	}
	/** Mount a RiskConfirmation modal and resolve with the user's choice. */
	function confirmViaReact(copy, title) {
		let root;
		const host = document.createElement("div");
		try {
			document.body.appendChild(host);
			root = (0, react_dom_client.createRoot)(host);
		} catch {
			host.remove();
			return;
		}
		return new Promise((resolve) => {
			const dismiss = (result) => {
				root.unmount();
				host.remove();
				resolve(result);
			};
			const Dialog = () => {
				const [acknowledged, setAcknowledged] = (0, react.useState)(false);
				return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.RiskConfirmation, {
					open: true,
					title: copy.raw("confirm.title"),
					description: copy.t("menu.confirmBody", { name: title }),
					acknowledgeLabel: copy.raw("confirm.ack"),
					cancelLabel: copy.raw("confirm.cancel"),
					confirmLabel: copy.raw("confirm.confirm"),
					acknowledged,
					onAcknowledgedChange: setAcknowledged,
					onCancel: () => {
						dismiss(false);
					},
					onConfirm: () => {
						dismiss(true);
					}
				});
			};
			root.render(/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Dialog, {}));
		});
	}
	/** Ask the user to confirm (platform modal when available). */
	async function confirmDelete(copy, title) {
		const modal = confirmViaReact(copy, title);
		if (modal !== void 0) return await modal;
		return window.confirm(copy.t("menu.confirmBody", { name: title }));
	}
	/** Build the injected item from the platform's last menu item. */
	function buildItem(template, copy, onSelect) {
		const wrap = template.parentElement?.cloneNode(true);
		if (wrap === null) return void 0;
		const button = wrap.querySelector("button[role=\"menuitem\"]");
		if (button === null) return void 0;
		button.removeAttribute("aria-haspopup");
		button.removeAttribute("aria-expanded");
		button.setAttribute(INJECTED_ATTR, "1");
		button.style.color = "var(--dsw-alias-state-error-primary, #e5484d)";
		const label = button.querySelector("[class*=\"itemLabel\"]") ?? leafTextSpan(button);
		if (label !== null) label.textContent = copy.raw("menu.item");
		const icon = button.querySelector("[class*=\"itemIcon\"]");
		if (icon !== null) {
			icon.style.color = "var(--dsw-alias-state-error-primary, #e5484d)";
			icon.innerHTML = TRASH_SVG;
		} else {
			const span = document.createElement("span");
			span.className = "dsh-session-dustbin-menu-icon";
			span.style.color = "var(--dsw-alias-state-error-primary, #e5484d)";
			span.innerHTML = TRASH_SVG;
			button.prepend(span);
		}
		button.addEventListener("click", (event) => {
			event.preventDefault();
			event.stopPropagation();
			onSelect();
		});
		return wrap;
	}
	/**
	* Install the MutationObserver-driven menu injection.
	* @param fetchFn - loopback fetch bound by the client entry.
	* @returns a disposer removing the observer.
	*/
	function installSidebarMenu(fetchFn) {
		if (typeof document === "undefined" || typeof MutationObserver === "undefined") return () => {};
		ensureDangerStyle();
		/** Handle one recognised menu (async work is fire-and-forget). */
		const injectInto = (root, title) => {
			const viewport = itemViewport(root);
			if (viewport === null) return;
			if (viewport.querySelector(`[${INJECTED_ATTR}]`) !== null) return;
			const buttons = menuButtons(viewport);
			const template = buttons[buttons.length - 1];
			if (template === void 0) return;
			const copy = copyForLabels(buttons.map((button) => (button.textContent ?? "").trim()));
			menuInjectionStatus.observed += 1;
			const wrap = buildItem(template, copy, () => {
				(async () => {
					closeMenu();
					if (await confirmDelete(copy, title === "" ? copy.raw("menu.item") : title) !== true) return;
					const sessionId = await resolveSessionId(fetchFn, title);
					if (sessionId === void 0) {
						window.alert(copy.raw("action.locateFailed"));
						return;
					}
					const failure = await performDelete(fetchFn, sessionId);
					if (failure !== "") {
						menuInjectionStatus.lastError = failure;
						window.alert(copy.t("action.deleteFailed", { message: failure }));
						return;
					}
					menuInjectionStatus.lastError = "";
				})();
			});
			if (wrap === void 0) return;
			viewport.appendChild(wrap);
			menuInjectionStatus.injected += 1;
		};
		/** One sweep: inject into every open session menu that lacks the item. */
		const sweep = () => {
			const menus = Array.from(document.querySelectorAll("div[role=\"menu\"]"));
			if (menus.length === 0) return;
			const title = rowTitle(openSessionRow());
			for (const menu of menus) try {
				if (isSessionMenu(menu) === false) continue;
				injectInto(menu, title);
			} catch (error) {
				menuInjectionStatus.lastError = error instanceof Error ? error.message : String(error);
			}
		};
		let scheduled = false;
		const observer = new MutationObserver(() => {
			if (scheduled) return;
			scheduled = true;
			queueMicrotask(() => {
				scheduled = false;
				sweep();
			});
		});
		observer.observe(document.body, {
			childList: true,
			subtree: true
		});
		return () => {
			observer.disconnect();
		};
	}
	//#endregion
	//#region /0cssm:src/client/dustbin-card.module.css.js
	const css = "/* dsh-session-dustbin settings card.\n   Values are copied verbatim from the platform's own card contract so this card\n   is visually identical to its siblings in Settings → 插件 → 可配置:\n     - shell / header / body / footer  ← @deepseek-ai/dsh-client-ui-settings-plugins PluginCard.dsh_sdb_module_8zljdv.dsh_sdb_css_8zljdv\n     - row (field) / label / badge / hint ← same package's fields.dsh_sdb_module_8zljdv.dsh_sdb_css_8zljdv\n   Class names are local; the build scopes them to dsh_sdb_* tokens. */\n\n.dsh_sdb_card_8zljdv {\n  border: 1px solid var(--dsw-alias-border-l2);\n  background: var(--dsw-alias-bg-layer-3);\n  border-radius: 12px;\n  list-style: none;\n  transition: border-color 0.16s, background 0.16s;\n}\n\n.dsh_sdb_card_8zljdv:hover {\n  border-color: var(--dsw-alias-label-dimmed);\n}\n\n.dsh_sdb_cardOpen_8zljdv {\n  background: var(--dsw-alias-bg-layer-2);\n  border-color: var(--dsw-alias-label-dimmed);\n}\n\n.dsh_sdb_header_8zljdv {\n  appearance: none;\n  width: 100%;\n  font: inherit;\n  color: inherit;\n  text-align: left;\n  cursor: pointer;\n  background: 0 0;\n  border: 0;\n  border-radius: 12px;\n  align-items: center;\n  gap: 12px;\n  padding: 14px 16px;\n  display: flex;\n}\n\n.dsh_sdb_header_8zljdv:focus-visible {\n  outline: 2px solid var(--dsw-alias-brand-primary);\n  outline-offset: -2px;\n}\n\n.dsh_sdb_headText_8zljdv {\n  flex-direction: column;\n  flex: 1;\n  gap: 4px;\n  min-width: 0;\n  display: flex;\n}\n\n.dsh_sdb_name_8zljdv {\n  color: var(--dsw-alias-label-primary);\n  font-size: 15px;\n  font-weight: 600;\n  line-height: 1.4;\n}\n\n.dsh_sdb_description_8zljdv {\n  color: var(--dsw-alias-label-tertiary);\n  font-size: 13px;\n  line-height: 1.5;\n}\n\n.dsh_sdb_pending_8zljdv {\n  white-space: nowrap;\n  background: var(--dsw-alias-bg-module-platform);\n  color: var(--dsw-alias-label-secondary);\n  border-radius: 999px;\n  flex: none;\n  padding: 1px 8px;\n  font-size: 11px;\n  font-weight: 500;\n  line-height: 17px;\n}\n\n.dsh_sdb_chevron_8zljdv {\n  color: var(--dsw-alias-label-tertiary);\n  flex: none;\n  transition: transform 0.16s;\n}\n\n.dsh_sdb_chevronOpen_8zljdv {\n  transform: rotate(180deg);\n}\n\n.dsh_sdb_body_8zljdv {\n  border-top: 1px solid var(--dsw-alias-border-l2);\n  margin: 0 16px;\n  padding-bottom: 8px;\n}\n\n.dsh_sdb_field_8zljdv {\n  flex-direction: column;\n  gap: 6px;\n  padding: 12px 0;\n  display: flex;\n}\n\n.dsh_sdb_field_8zljdv + .dsh_sdb_field_8zljdv {\n  border-top: 1px solid var(--dsw-alias-border-l2);\n}\n\n.dsh_sdb_head_8zljdv {\n  align-items: center;\n  gap: 8px;\n  display: flex;\n}\n\n.dsh_sdb_label_8zljdv {\n  min-width: 0;\n  color: var(--dsw-alias-label-primary);\n  flex: 1;\n  font-size: 13px;\n  font-weight: 500;\n  line-height: 1.5;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.dsh_sdb_badges_8zljdv {\n  align-items: center;\n  gap: 8px;\n  flex: none;\n  display: inline-flex;\n}\n\n.dsh_sdb_badge_8zljdv {\n  white-space: nowrap;\n  background: var(--dsw-alias-bg-module-platform);\n  color: var(--dsw-alias-label-secondary);\n  border-radius: 999px;\n  padding: 1px 8px;\n  font-size: 11px;\n  font-weight: 500;\n  line-height: 17px;\n}\n\n.dsh_sdb_badgeMuted_8zljdv {\n  white-space: nowrap;\n  color: var(--dsw-alias-label-tertiary);\n  border-radius: 999px;\n  padding: 1px 8px;\n  font-size: 11px;\n  line-height: 17px;\n}\n\n.dsh_sdb_hint_8zljdv {\n  color: var(--dsw-alias-label-tertiary);\n  margin: 0;\n  font-size: 12px;\n  line-height: 1.5;\n}\n\n.dsh_sdb_failed_8zljdv {\n  min-width: 0;\n  color: var(--dsw-alias-label-error);\n  margin: 12px 0 0;\n  font-size: 12px;\n  line-height: 1.5;\n}\n\n.dsh_sdb_note_8zljdv {\n  color: var(--dsw-alias-label-secondary);\n  margin: 12px 0 0;\n  font-size: 12px;\n  line-height: 1.5;\n}\n\n.dsh_sdb_empty_8zljdv {\n  color: var(--dsw-alias-label-tertiary);\n  margin: 12px 0 0;\n  font-size: 13px;\n  line-height: 1.5;\n}\n\n.dsh_sdb_footer_8zljdv {\n  border-top: 1px solid var(--dsw-alias-border-l2);\n  justify-content: flex-end;\n  align-items: center;\n  gap: 8px;\n  padding: 12px 0 4px;\n  display: flex;\n}\n\n/* Card-local action buttons follow PluginCard's discard/save geometry. */\n.dsh_sdb_refresh_8zljdv,\n.dsh_sdb_danger_8zljdv {\n  appearance: none;\n  font: inherit;\n  cursor: pointer;\n  border: 1px solid transparent;\n  border-radius: 8px;\n  padding: 5px 14px;\n  font-size: 13px;\n  line-height: 1.5;\n  background: 0 0;\n}\n\n.dsh_sdb_refresh_8zljdv {\n  border-color: var(--dsw-alias-border-l2);\n  color: var(--dsw-alias-label-secondary);\n}\n\n.dsh_sdb_refresh_8zljdv:hover:not(:disabled) {\n  color: var(--dsw-alias-label-primary);\n  border-color: var(--dsw-alias-label-dimmed);\n}\n\n.dsh_sdb_danger_8zljdv {\n  border-color: var(--dsw-alias-state-error-primary);\n  color: var(--dsw-alias-state-error-primary);\n}\n\n.dsh_sdb_danger_8zljdv:hover:not(:disabled) {\n  background: var(--dsw-alias-state-error-primary);\n  color: var(--dsw-alias-label-primary-foreground);\n}\n\n.dsh_sdb_refresh_8zljdv:disabled,\n.dsh_sdb_danger_8zljdv:disabled {\n  cursor: not-allowed;\n  opacity: 0.4;\n}\n";
	const tagId = "@local/dsh-session-dustbin/src/client/dustbin-card.module.css";
	if (typeof document !== "undefined" && document.querySelector("style[data-plugin-css=" + JSON.stringify(tagId) + "]") === null) {
		const tag = document.createElement("style");
		tag.dataset.pluginCss = tagId;
		tag.textContent = css;
		document.head.appendChild(tag);
	}
	var dustbin_card_module_css_default = {
		"module": "dsh_sdb_module_8zljdv",
		"css": "dsh_sdb_css_8zljdv",
		"card": "dsh_sdb_card_8zljdv",
		"cardOpen": "dsh_sdb_cardOpen_8zljdv",
		"header": "dsh_sdb_header_8zljdv",
		"headText": "dsh_sdb_headText_8zljdv",
		"name": "dsh_sdb_name_8zljdv",
		"description": "dsh_sdb_description_8zljdv",
		"pending": "dsh_sdb_pending_8zljdv",
		"chevron": "dsh_sdb_chevron_8zljdv",
		"chevronOpen": "dsh_sdb_chevronOpen_8zljdv",
		"body": "dsh_sdb_body_8zljdv",
		"field": "dsh_sdb_field_8zljdv",
		"head": "dsh_sdb_head_8zljdv",
		"label": "dsh_sdb_label_8zljdv",
		"badges": "dsh_sdb_badges_8zljdv",
		"badge": "dsh_sdb_badge_8zljdv",
		"badgeMuted": "dsh_sdb_badgeMuted_8zljdv",
		"hint": "dsh_sdb_hint_8zljdv",
		"failed": "dsh_sdb_failed_8zljdv",
		"note": "dsh_sdb_note_8zljdv",
		"empty": "dsh_sdb_empty_8zljdv",
		"footer": "dsh_sdb_footer_8zljdv",
		"refresh": "dsh_sdb_refresh_8zljdv",
		"danger": "dsh_sdb_danger_8zljdv"
	};
	//#endregion
	//#region src/client/DustbinCard.tsx
	/**
	* The dsh-session-dustbin settings card: lists the sessions in the archive set
	* and permanently deletes one on request.
	*
	* Deliberately head-frame only: every row shows what the host read from the
	* session's projection head frame (title / creation time / workspace), and
	* there is NO conversation viewer — no session log is ever decoded.
	*
	* The markup mirrors the platform's own `PluginCard` shell (header with
	* name/description/pill + chevron, body, footer) and its `fields` row pattern,
	* so this card is indistinguishable from its siblings (终端 / agent 循环 / …)
	* in Settings → 插件 → 可配置.
	*
	* @module dsh-session-dustbin/client/DustbinCard
	*/
	/** Parse a bridge response defensively. */
	async function readBridgeJson(response) {
		if (!response.ok) throw new Error(`HTTP ${response.status}`);
		const text = await response.text();
		if (text.trim() === "") throw new Error("empty response");
		return JSON.parse(text);
	}
	/** "N 分钟前 / N 天前" from an epoch-ms timestamp, through the dictionary. */
	function relativeTime(ms, t) {
		if (ms <= 0) return t("row.unknownTime");
		const minutes = Math.floor((Date.now() - ms) / 6e4);
		if (minutes < 1) return t("time.justNow");
		if (minutes < 60) return t("time.minutes", { n: minutes });
		const hours = Math.floor(minutes / 60);
		if (hours < 24) return t("time.hours", { n: hours });
		const days = Math.floor(hours / 24);
		if (days < 30) return t("time.days", { n: days });
		return new Date(ms).toLocaleString();
	}
	/** Short id suffix for the row meta line. */
	function shortId(id) {
		return id.replace(/^session-/, "").slice(0, 8);
	}
	/**
	* Render the session-dustbin card.
	* @param props - locale seat + the loopback fetch face.
	* @returns the card element.
	*/
	function DustbinCard(props) {
		const { t: raw, fetchFn } = props;
		const t = (0, react.useCallback)((key, values) => format(raw(key), values), [raw]);
		const [rows, setRows] = (0, react.useState)(void 0);
		const [orphans, setOrphans] = (0, react.useState)(0);
		const [error, setError] = (0, react.useState)(void 0);
		const [notice, setNotice] = (0, react.useState)(void 0);
		const [open, setOpen] = (0, react.useState)(false);
		const [busyId, setBusyId] = (0, react.useState)(void 0);
		const [target, setTarget] = (0, react.useState)(void 0);
		const [acknowledged, setAcknowledged] = (0, react.useState)(false);
		const [bridgeUp, setBridgeUp] = (0, react.useState)(void 0);
		const load = (0, react.useCallback)(async () => {
			setError(void 0);
			try {
				const body = await readBridgeJson(await fetchFn(DUSTBIN_API.list, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: "{}"
				}));
				if (body.ok !== true) throw new Error(body.message ?? "list failed");
				setBridgeUp(true);
				setRows(body.sessions ?? []);
				setOrphans((body.orphans ?? []).length);
			} catch (loadError) {
				setBridgeUp(false);
				setRows([]);
				setError(loadError instanceof Error && loadError.message !== "" ? t("card.loadFailed", { message: loadError.message }) : t("card.bridgeUnavailable"));
			}
		}, [fetchFn, t]);
		(0, react.useEffect)(() => {
			load();
		}, [load]);
		const onDelete = (0, react.useCallback)(async (session) => {
			setBusyId(session.id);
			setNotice(void 0);
			setError(void 0);
			try {
				const body = await readBridgeJson(await fetchFn(DUSTBIN_API.delete, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ sessionId: session.id })
				}));
				if (body.ok !== true) throw new Error(body.message ?? "delete failed");
				setNotice(body.archiveError === void 0 ? t("action.deleted") : t("action.deleteFailed", { message: body.archiveError }));
			} catch (deleteError) {
				setError(t("action.deleteFailed", { message: deleteError instanceof Error ? deleteError.message : String(deleteError) }));
			} finally {
				setBusyId(void 0);
				setTarget(void 0);
				setAcknowledged(false);
				load();
			}
		}, [
			fetchFn,
			load,
			t
		]);
		const archived = (rows ?? []).filter((row) => row.archived);
		const title = raw("card.title");
		return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", {
			className: open ? `${dustbin_card_module_css_default.card} ${dustbin_card_module_css_default.cardOpen}` : dustbin_card_module_css_default.card,
			children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
					type: "button",
					className: dustbin_card_module_css_default.header,
					"aria-expanded": open,
					"aria-label": `${open ? "collapse" : "expand"}: ${title}`,
					onClick: () => {
						setOpen(!open);
					},
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							className: dustbin_card_module_css_default.headText,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: dustbin_card_module_css_default.name,
								children: title
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: dustbin_card_module_css_default.description,
								children: raw("card.description")
							})]
						}),
						archived.length > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: dustbin_card_module_css_default.pending,
							children: t("card.archivedCount", { n: archived.length })
						}) : null,
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconChevronDownOutline14, { className: open ? `${dustbin_card_module_css_default.chevron} ${dustbin_card_module_css_default.chevronOpen}` : dustbin_card_module_css_default.chevron })
					]
				}),
				open ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: dustbin_card_module_css_default.body,
					children: [
						error !== void 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: dustbin_card_module_css_default.failed,
							role: "status",
							children: error
						}) : null,
						notice !== void 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: dustbin_card_module_css_default.note,
							role: "status",
							children: notice
						}) : null,
						rows === void 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: dustbin_card_module_css_default.empty,
							children: raw("card.loading")
						}) : null,
						rows !== void 0 && archived.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: dustbin_card_module_css_default.empty,
							children: raw("card.empty")
						}) : null,
						archived.map((session) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: dustbin_card_module_css_default.field,
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: dustbin_card_module_css_default.head,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: dustbin_card_module_css_default.label,
										title: session.id,
										children: session.title
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										className: dustbin_card_module_css_default.badges,
										children: [
											session.workspace !== "" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: dustbin_card_module_css_default.badge,
												children: session.workspace
											}) : null,
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: dustbin_card_module_css_default.badgeMuted,
												children: relativeTime(session.createdAt, t)
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: dustbin_card_module_css_default.badgeMuted,
												children: t("row.shortId", { id: shortId(session.id) })
											})
										]
									}),
									busyId !== session.id ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: dustbin_card_module_css_default.danger,
										onClick: () => {
											setTarget(session);
											setAcknowledged(false);
										},
										children: raw("action.delete")
									}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: dustbin_card_module_css_default.badgeMuted,
										children: raw("action.deleting")
									})
								]
							})
						}, session.id)),
						orphans > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: dustbin_card_module_css_default.hint,
							children: t("card.orphanHint", { n: orphans })
						}) : null,
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: dustbin_card_module_css_default.hint,
							children: bridgeUp === false ? raw("card.bridgeUnavailable") : menuInjectionStatus.injected > 0 ? t("card.injectionActive", { n: menuInjectionStatus.injected }) : raw("card.injectionIdle")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: dustbin_card_module_css_default.footer,
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: dustbin_card_module_css_default.refresh,
								onClick: () => {
									load();
								},
								children: raw("card.refresh")
							})
						})
					]
				}) : null,
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.RiskConfirmation, {
					open: target !== void 0,
					title: raw("confirm.title"),
					description: target === void 0 ? "" : t("confirm.body", { name: target.title }),
					acknowledgeLabel: raw("confirm.ack"),
					cancelLabel: raw("confirm.cancel"),
					confirmLabel: raw("confirm.confirm"),
					acknowledged,
					onAcknowledgedChange: setAcknowledged,
					onCancel: () => {
						setTarget(void 0);
						setAcknowledged(false);
					},
					onConfirm: () => {
						if (target !== void 0) onDelete(target);
					}
				})
			]
		});
	}
	//#endregion
	//#region src/client/index.ts
	/** Locale namespace this plugin owns. */
	const NS = "dsh-session-dustbin";
	/** Required services (fiber inject waiting — the runtime must be up first). */
	const inject = [
		"slots",
		"locale",
		"connection"
	];
	/**
	* Mount the settings card and the sidebar menu injection.
	* @param ctx - client root context (services: slots, locale, connection).
	*/
	function apply(ctx) {
		try {
			ctx.effect(() => ctx.locale.register(NS, {
				zh,
				en
			}), "dsh-session-dustbin: dictionaries");
		} catch (error) {
			console.warn("[dsh-session-dustbin] locale registration failed:", error);
		}
		const loopback = ctx.get("connection")?.isLoopback === true;
		const bridgeFetch = loopback ? (input, init) => fetch(input, init) : () => {
			throw new Error("dsh-session-dustbin bridge is loopback-only");
		};
		try {
			ctx.slots.inject("settings.plugin.item", () => ctx.slots.register({
				name: "settings.plugin.item",
				key: NS,
				order: 40,
				locale: NS,
				inject: () => ({ fetchFn: bridgeFetch })
			}, DustbinCard));
		} catch (error) {
			console.warn("[dsh-session-dustbin] settings card registration failed:", error);
		}
		if (loopback) try {
			const dispose = installSidebarMenu(bridgeFetch);
			ctx.effect(() => dispose, "dsh-session-dustbin: sidebar menu injection");
		} catch (error) {
			console.warn("[dsh-session-dustbin] sidebar menu injection failed:", error);
		}
	}
	//#endregion
	exports.apply = apply;
	exports.inject = inject;
	
		return module.exports;
	}
});
