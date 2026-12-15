import ModUtils, { insert } from "../modUtils.js"

export const requiredVariables = ["game"];

export default (/** @type {ModUtils} */ { modifyCode, insertCode, replaceRawCode, matchRawCode, safeDictionary, waitForMinification }) => {

    // capture the minified names of the map list expression (mapRoot.mapList.mapArray[mapRoot.mapCurrent].name)
    // from the game's own map info panel code; matchRawCode fails the build with a clear error if a game
    // update changes the surrounding code, instead of silently breaking the feature at runtime
    const { mapRoot, mapList, mapArray, mapCurrent } = matchRawCode(
        `if(mapRoot.mapList.mapArray[mapRoot.mapCurrent].name.length){infoFn(__L([mapRoot.mapList.mapArray[mapRoot.mapCurrent].name]))}`
    );

    modifyCode(`
        ${insert(`__fx.hoveringTooltip.display = function(mouseX, mouseY) {
            var coordX = bO.hP(mouseX), coordY = bO.hR(mouseY), point = bO.ez(bO.fW(coordX, coordY));
            if (bO.isInMapBounds(coordX, coordY)) {
                __fx.hoveringTooltip.setMapLocation(1 === game.data.mapType ? mapRoot.mapList.mapArray[mapRoot.mapCurrent].name : null,
                    bO.ft(point >> 2), bO.fv(point >> 2));
                (function(lj, lk, en) {
                    a6b(lj, lk, en);
                }(mouseX, mouseY, point))
            }
        }`)}
        this.click = function(lj, lk, a39) {
		var hO = bO.hP(lj);
		var hQ = bO.hR(lk);
		var ev = bO.fW(hO, hQ);
		var en = bO.ez(ev);
		var a6a = (a0.a1.iI() ? 0.025 : 0.0144) * h___.iJ;
		var eY = performance.now();
		if (Math.abs(lj - a6H) > a6a || Math.abs(lk - a6I) > a6a || eY > eX + 500) { return false; }
		eX = eY;
		if (bL.rU()) {
			bL.hE = lj;
			bL.hF = lk;
			b7.ec(1);
			b8.ec(1);
		}
		if (!bO.isInMapBounds(hO, hQ)) { return false; }
		if (!menu.isOpen && !this.panelHit() && orders.ships.click(lj, lk, ev, a39)) { return true; }
		if (a39) {
			a6b(lj, lk, en);
			return false;
		}
        /*...*/}`, { dictionary: { game: safeDictionary.game, mapRoot, mapList, mapArray, mapCurrent } })

    // append the hovered map location name after the coordinates in the tooltip text
    replaceRawCode(
        `align(55,0);draw(220,coords,55,player,c1.qa,c2.qX,-1,flag,undefined,undefined,true)`,
        `align(55,0);coords=__fx.hoveringTooltip.formatCoordinateText(coords),draw(220,coords,55,player,c1.qa,c2.qX,-1,flag,undefined,undefined,true)`
    );

    insertCode(`player = aQ.eF(eR);
		if ((game.gIsReplay || game.gIsObserver) /* here */ && player !== game.playerId) { game.playerId = player; someObj.someFn(); }
		str = __L(/* Player: {0} */ [b0.context.truncateAndFillText(playerData.rawPlayerNames[player], b0.qZ.sN(0, 10), 150)]) + "   ";
		str += __L(/* Strength: {10} */ [b0.rY.formatNumber(playerData.playerBalances[player])]) + "   ";
		str += __L(/* Territory: {10} */ [b0.rY.formatNumber(playerData.playerTerritories[player])]) + "   ";`,
    `&& __fx.hoveringTooltip.active === false`)
    
    waitForMinification(() => {
        replaceRawCode("aK.nH=(window.devicePixelRatio||1)*aEr,",
            `aK.nH = (window.devicePixelRatio || 1) * aEr, __fx.hoveringTooltip.canvasPixelScale = aK.nH,`)
    })

}