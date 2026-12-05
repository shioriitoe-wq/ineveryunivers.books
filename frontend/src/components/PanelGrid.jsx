import { useEffect, useState } from "react";
import HomePanel from "./HomePanel";
import { getPublicSectionAccess } from "../services/accessService";

import books from "../assets/images/books.png";
import videos from "../assets/images/videos.png";
import soundtrack from "../assets/images/soundtrack.png";
import community from "../assets/images/community.png";

const PANELS = [
  { key: "books", image: books, title: "KNIHY", link: "/books", wing: "lt" },
  { key: "videos", image: videos, title: "VIDEA", link: "/videos", wing: "rt" },
  { key: "music", image: soundtrack, title: "SOUNDTRACK", link: "/soundtracks", wing: "lb" },
  { key: "community", image: community, title: "KOMUNITA", link: "/community", wing: "rb" },
];

function PanelGrid({ hoveredWing, setHoveredWing }) {
  const [sections, setSections] = useState(null);

  useEffect(() => {
    let active = true;
    getPublicSectionAccess()
      .then((result) => {
        if (active) setSections(result);
      })
      .catch((error) => {
        // Fail closed: unknown access decisions must never become clickable.
        console.error("Nepodařilo se ověřit přístup k hlavním sekcím.", error);
        if (active) setSections({});
      });
    return () => {
      active = false;
    };
  }, []);

  if (sections === null) return null;

  return (
    <section className="panel-grid">
      {PANELS.map((panel) => {
        const decision = sections[panel.key];
        // The API omits hidden and unknown resources.
        if (!decision) return null;
        return (
          <HomePanel
            key={panel.key}
            image={panel.image}
            title={panel.title}
            link={panel.link}
            wing={panel.wing}
            hoveredWing={hoveredWing}
            setHoveredWing={setHoveredWing}
            accessStatus={decision.access_status}
            lockedMessage={decision.locked_message}
          />
        );
      })}
    </section>
  );
}

export default PanelGrid;
