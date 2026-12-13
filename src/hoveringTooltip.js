import { getSettings } from "./settings.js";
import { getVar } from "./gameInterface.js";
import { findRealisticMapLocation } from "./realisticMapLocations.js";

const hoveringTooltip = new (function() {
    let recentlyShown = false;
    let hoveredMapLocation = null;
    this.display = () => {}; // this gets populated by the modified game script
    this.active = false;
    this.canvasPixelScale = 1;
    this.setMapLocation = (mapName, x, y) => {
        hoveredMapLocation = findRealisticMapLocation(mapName, x, y);
    };
    this.formatCoordinateText = text =>
        this.active && hoveredMapLocation ? `${text} ${hoveredMapLocation}` : text;

    function handler(e) {
        if (!getSettings().hoveringTooltip || !getVar("gameState") || recentlyShown) return;
        let x, y;
        // https://stackoverflow.com/a/61732450
        if (e.type.includes(`touch`)) {
            const { touches, changedTouches } = e.originalEvent ?? e;
            const touch = touches[0] ?? changedTouches[0];
            x = touch.pageX;
            y = touch.pageY;
        } else if (e.type.includes(`mouse`)) {
            x = e.clientX;
            y = e.clientY;
        }

        recentlyShown = true;
        try {
            this.active = true;
            this.display(this.canvasPixelScale * x, this.canvasPixelScale * y);
            this.active = false;
        } catch (e) { console.error(e) }
        // for better performance, reduce the tooltip display frequency to no more than once every 100 ms
        setTimeout(() => recentlyShown = false, 100);
    }
    document.getElementById("canvasA").addEventListener("mousemove", handler.bind(this));
    document.getElementById("canvasA").addEventListener("touchstart", handler.bind(this));
});
export default hoveringTooltip