import * as Kit from "@heliasar/mcp-ui-kit";
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";

const options = [
  { value: "list", label: "List" },
  { value: "grid", label: "Grid" },
];

function Catalog() {
  const [view, setView] = useState("list");
  const [rating, setRating] = useState(3);
  const [saved, setSaved] = useState(false);
  const save = () => {
    setSaved(true);
    Kit.toast("Saved");
  };

  return (
    <main>
      <h1>Liquid Glass</h1>
      <section>
        <Kit.GlassTabs options={options} aria-label="View" value={view} onValueChange={setView} />
        <Kit.GlassSelect
          label="Layout"
          options={options}
          value={view}
          onValueChange={(value) => setView(value ?? "list")}
        />
        <Kit.GlassMenu>
          <Kit.GlassMenuTrigger>Actions</Kit.GlassMenuTrigger>
          <Kit.GlassMenuContent>
            <Kit.GlassMenuItem onSelect={save}>Save item</Kit.GlassMenuItem>
            <Kit.GlassMenuSeparator />
            <Kit.GlassMenuCheckboxItem value="saved" checked={saved} onCheckedChange={setSaved}>
              Favorite
            </Kit.GlassMenuCheckboxItem>
          </Kit.GlassMenuContent>
        </Kit.GlassMenu>
      </section>
      <section>
        <Kit.Checkbox label="Saved" checked={saved} onChange={setSaved} />
        <Kit.Switch label="Alerts" checked={false} />
        <Kit.RangeSlider label="Rating" min={1} max={5} value={rating} onChange={setRating} />
        <output>
          {view} · {rating} · {saved ? "saved" : "unsaved"}
        </output>
      </section>
      <section>
        <Kit.GlassButton onClick={save}>Save</Kit.GlassButton>
        <Kit.GlassActionButton onAction={save}>Apply</Kit.GlassActionButton>
        <Kit.GlassButtonGroup aria-label="Page">
          <Kit.GlassButtonGroupItem>Previous</Kit.GlassButtonGroupItem>
          <Kit.GlassButtonGroupSeparator />
          <Kit.GlassButtonGroupItem>Next</Kit.GlassButtonGroupItem>
        </Kit.GlassButtonGroup>
        <Kit.GlassBadge>New</Kit.GlassBadge>
      </section>
      <section>
        <Kit.GlassDropdownMenu>
          <Kit.GlassDropdownMenuTrigger>Sort</Kit.GlassDropdownMenuTrigger>
          <Kit.GlassDropdownMenuContent>
            <Kit.GlassDropdownMenuItem>Newest</Kit.GlassDropdownMenuItem>
          </Kit.GlassDropdownMenuContent>
        </Kit.GlassDropdownMenu>
        <Kit.GlassPopover>
          <Kit.GlassPopoverTrigger>Details</Kit.GlassPopoverTrigger>
          <Kit.GlassPopoverContent>
            <Kit.GlassPopoverTitle>Item details</Kit.GlassPopoverTitle>
            <Kit.GlassPopoverClose>Done</Kit.GlassPopoverClose>
          </Kit.GlassPopoverContent>
        </Kit.GlassPopover>
        <Kit.GlassDialog>
          <Kit.GlassDialogTrigger>Settings</Kit.GlassDialogTrigger>
          <Kit.GlassDialogContent>
            <Kit.GlassDialogTitle>Display settings</Kit.GlassDialogTitle>
            <Kit.GlassDialogDescription>Choose your layout.</Kit.GlassDialogDescription>
            <Kit.GlassDialogFooter>
              <Kit.GlassDialogClose>Close</Kit.GlassDialogClose>
            </Kit.GlassDialogFooter>
          </Kit.GlassDialogContent>
        </Kit.GlassDialog>
        <Kit.GlassInput aria-label="Title" placeholder="Title" />
      </section>
      <section>
        <Kit.GlassCard className="sample-card">
          Rating <Kit.GlassCounter value={rating} />
        </Kit.GlassCard>
        <Kit.GlassSearch
          label="Find item"
          layers={[
            { value: "all", label: "All", icon: <Kit.Icon name="search" />, items: options },
          ]}
        />
        <Kit.GlassSlideToConfirm hint={false} onConfirm={save}>
          Slide to save
        </Kit.GlassSlideToConfirm>
      </section>
      <Kit.GlassAccordion variant="tiles">
        <Kit.GlassAccordionItem value="about">
          <Kit.GlassAccordionTrigger>About</Kit.GlassAccordionTrigger>
          <Kit.GlassAccordionContent>Sample content</Kit.GlassAccordionContent>
        </Kit.GlassAccordionItem>
      </Kit.GlassAccordion>
      <section>
        <Kit.GlassDateReel
          mode="date"
          defaultValue="2026-01-15"
          aria-label="Start date"
          intro={false}
        />
      </section>
      <Kit.GlassToaster gather={false} />
      <div id="host" className="hidden absolute p-4">
        Host content
      </div>
      <button
        onClick={(event) => {
          const change = () => setView("grid");
          if (
            !Kit.sweepPage({
              ...Kit.sweepFrom(event.currentTarget),
              work: Promise.resolve(),
              change,
            })
          )
            change();
        }}
      >
        Change view
      </button>
    </main>
  );
}

function PopoverExample() {
  const centered = location.hash === "#center";
  const single = location.hash === "#single";

  return (
    <div className="popover-example">
      <Kit.GlassPopover tempo="quick">
        <Kit.GlassPopoverTrigger>Preferences</Kit.GlassPopoverTrigger>
        <Kit.GlassPopoverContent
          scrollable
          surfaceClassName="settings-surface"
          className="settings"
          over={centered ? "center" : "edge"}
          collisionPadding={centered ? 16 : undefined}
          side="top"
          align="end"
        >
          <header>
            <Kit.GlassPopoverTitle>Reading</Kit.GlassPopoverTitle>
            {!single && <Kit.GlassPopoverClose>Close</Kit.GlassPopoverClose>}
          </header>
          <Kit.GlassPopoverDescription>
            Choose how you want to read articles in this collection. These preferences apply on this
            device.
          </Kit.GlassPopoverDescription>
          {single ? (
            <p>
              Saved preferences apply to new articles and the ones you already have open. You can
              change them any time by returning to the reading preferences menu.
            </p>
          ) : (
            <>
              <label>
                <input type="checkbox" /> Show illustrations
              </label>
              <label>
                <input type="checkbox" /> Use larger type
              </label>
            </>
          )}
          <Kit.GlassPopoverClose variant="solid">Save</Kit.GlassPopoverClose>
        </Kit.GlassPopoverContent>
      </Kit.GlassPopover>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>{location.search === "?popover" ? <PopoverExample /> : <Catalog />}</StrictMode>,
);
