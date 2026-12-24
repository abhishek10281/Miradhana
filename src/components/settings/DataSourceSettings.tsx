"use client";

import { useMe } from "@/lib/me";
import { DATA_SOURCES } from "@/lib/dataSources";

/** Settings → Data sources: where holdings can come from on this install, and which are on (`MIRADHANA_DATA_SOURCES`). */
export function DataSourceSettings() {
  const me = useMe((state) => state.me);
  const enabled = me?.dataSources ?? [];
  return (
    <section className="panel settings-block" id="data-sources" aria-labelledby="sources-h">
      <div className="panel-head">
        <h2 id="sources-h">Data sources</h2>
        <span className="small mute">
          {me ? `Storage: ${me.storage === "supabase" || me.storage === "postgres" ? "your database" : me.storage === "local" ? "built-in database, saved to a folder" : "built-in database, in memory"}` : ""}
        </span>
      </div>
      <ul className="plug-list">
        {DATA_SOURCES.map((source) => {
          const on = enabled.includes(source.key);
          return (
            <li key={source.key} className={on ? undefined : "off"}>
              <div>
                <b>{source.label}</b>
                <span className="small mute">{source.description}</span>
                <span className="small">Needs: {source.needs}</span>
              </div>
              <span className={`pill${on ? " ok" : ""}`}>{on ? "On" : "Off"}</span>
            </li>
          );
        })}
      </ul>
      {me?.storage === "memory" && (
        <p className="notice" style={{ marginTop: 12 }}>
          The built-in database is in memory: changes last until the server restarts. Set <code>MIRADHANA_DATA_DIR</code> to keep them, or connect Supabase.
        </p>
      )}
      <p className="small mute" style={{ margin: "12px 0 0" }}>
        Switch sources on with <code>MIRADHANA_DATA_SOURCES</code>, for example <code>manual,kite-mcp</code> (see the README).
      </p>
    </section>
  );
}
