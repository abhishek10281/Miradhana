"use client";

import { useMe } from "@/lib/me";
import { MODULES } from "@/lib/modules";
import { useSettings } from "@/lib/store";

/**
 * Settings → Modules: every module, whether this install has it on
 * (`MIRADHANA_MODULES`), and a switch to hide it from your own menu. Hiding
 * only tidies the menu; the server decides what exists.
 */
export function ModuleSettings() {
  const me = useMe((state) => state.me);
  const hidden = useSettings((state) => state.hiddenModules);
  const setModuleHidden = useSettings((state) => state.setModuleHidden);
  const enabled = me?.modules ?? MODULES.map((definition) => definition.key);
  const shown = enabled.filter((key) => !hidden.includes(key));
  return (
    <section className="panel settings-block" id="modules" aria-labelledby="modules-h">
      <div className="panel-head">
        <h2 id="modules-h">Modules</h2>
        <span className="small mute">Show only what you use</span>
      </div>
      <ul className="plug-list">
        {MODULES.map((definition) => {
          const on = enabled.includes(definition.key);
          const visible = on && !hidden.includes(definition.key);
          return (
            <li key={definition.key} className={on ? undefined : "off"}>
              <div>
                <b>{definition.label}</b>
                <span className="small mute">{definition.description}</span>
                <span className="small mute plug-needs">Needs: {definition.needs}</span>
              </div>
              {on ? (
                <label className="plug-switch">
                  <input
                    type="checkbox"
                    checked={visible}
                    disabled={visible && shown.length <= 1}
                    onChange={(event) => setModuleHidden(definition.key, !event.target.checked)}
                    aria-label={`Show ${definition.label} in the menu`}
                  />
                  <span className="small">{visible ? "In menu" : "Hidden"}</span>
                </label>
              ) : (
                <span className="pill" title="Switched off for this install in MIRADHANA_MODULES">
                  Off on this server
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="small mute" style={{ margin: "12px 0 0" }}>
        The owner of this install switches modules on or off for everyone with <code>MIRADHANA_MODULES</code> (see the README).
      </p>
    </section>
  );
}
