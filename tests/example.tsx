import { Button } from "@heliasar/mcp-ui-kit";
import { StrictMode, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

function Example() {
  const [expanded, setExpanded] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        toggle.current?.focus();
      }}
    >
      <Button ref={toggle} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? "Show less" : "Show more"}
      </Button>

      <Button disabled onClick={() => setExpanded(true)}>
        Disabled
      </Button>
      <Button type="submit" className="accent">
        Submit
      </Button>
    </form>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Example />
  </StrictMode>,
);
