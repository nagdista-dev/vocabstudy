/* views/more.js — More (#/more): every place the phone tab bar does not
   hold, as one full page. The bottom bar's fifth stop is a real link
   here (icon "grid"); from 600px there is no More page — the sidebar
   holds these places and the router sends #/more home (app.js go()).
   Groups, labels, icons, hrefs and counts all come from VS.NAV
   (core/nav.js), the same list the sidebar draws. */
(function () {
  "use strict";
  const { html, icon } = VS;

  const GROUPS = [
    ["Explore", ["articles", "votube"]],
    ["You", ["progress", "paths", "share", "backup", "settings"]],
    ["VOLISH", ["community", "about"]],
  ];

  function rowMarkup(item) {
    const count = VS.navCount(item);
    return html`
      <a class="more-row" data-nav-id="${item.id}" href="${VS.navHref(item)}" aria-label="${VS.navAriaLabel(item)}"${item.external ? VS.raw(' target="_blank" rel="noopener"') : ""}>
        <span class="more-tile" aria-hidden="true">${icon(item.icon)}</span>
        <span class="more-row-label">${item.label}</span>
        ${count ? html`<span class="more-row-count" aria-hidden="true">${count}</span>` : ""}
        <span class="more-row-go" aria-hidden="true">${icon(item.external ? "external" : "chevron-right", "icon-sm")}</span>
      </a>`;
  }

  VS.views.more = {
    title: () => "More",

    render() {
      const add = VS.navItem("add");
      return html`
        <div class="page more-page view-enter">
          <header class="page-head"><div>
            <h1>More</h1>
          </div></header>

          <a class="btn btn-primary more-add" href="${VS.navHref(add)}">${icon(add.icon, "icon-sm")}<span>${add.label}</span></a>

          ${GROUPS.map(([title, ids]) => {
            const gid = "more-g-" + title.toLowerCase();
            return html`
              <section class="more-group" aria-labelledby="${gid}">
                <h2 class="more-group-title" id="${gid}">${title}</h2>
                <div class="more-card">${ids.map((id) => rowMarkup(VS.navItem(id)))}</div>
              </section>`;
          })}

          <p class="hint">Your words stay on this device.</p>
        </div>`;
    },
  };
})();
