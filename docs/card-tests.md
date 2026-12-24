<!-- Card text © Wehrlegig Games LLC, CC BY-NC-SA 4.0. See ../CREDITS.md. -->
# Pax Pamir card list and tests

All 100 court cards and 16 event cards, with the behaviour each one must show. Same content as `cards.json`; rules and rulings are in the spec document.

_Pax Pamir: Second Edition by Cole Wehrle, published by Wehrlegig Games LLC. Card text and data used under CC BY-NC-SA 4.0 (https://creativecommons.org/licenses/by-nc-sa/4.0/). Fan project, not affiliated with or endorsed by the publisher._

## Kabul

### 1. Mohan Lal

Intelligence 3, Russian prize. Icons: spy, spy, spy. Actions: move.

**Indispensable Advisors:** Your spies cannot be removed in battles with other spies.

- Play: resolves in this order: 3 spies on Kabul court cards.
- Offers exactly: move up to 3; one of them per turn.
- In court: hand limit rises by 3.
- Betrayed: the betrayer may take it as a Russian prize, changing loyalty if needed.
- A battle on any court card, not only this one, cannot select this player's spies.
- A battle site whose only enemy spies are protected is not offered.
- Discarding or betraying a card still returns this player's spies on it.

### 2. Jan-Fishan Khan

Intelligence 2, Russian prize. Icons: spy, spy, army, favored military. Actions: battle, move.

- Play: resolves in this order: 2 spies on Kabul court cards; 1 loyalty-coloured army in Kabul; favored suit becomes military.
- Offers exactly: battle up to 2, move up to 2; one of them per turn.
- In court: hand limit rises by 2.
- Betrayed: the betrayer may take it as a Russian prize, changing loyalty if needed.

### 3. Prince Akbar Khan

Intelligence 2, Afghan patriot. Icons: spy, spy, army, favored military. Actions: battle.

**Insurrection:** After resolving a Dominance Check, place two Afghan armies in Kabul.

- Play: resolves in this order: 2 spies on Kabul court cards; 1 Afghan army in Kabul; favored suit becomes military.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes Afghan, this card stays and counts as 1 influence.
- Offers exactly: battle up to 2; one of them per turn.
- In court: hand limit rises by 2.
- Betrayed: no prize is offered.
- After a successful check: blocks are cleared first, then two Afghan armies stand in Kabul.
- After an unsuccessful check: two Afghan armies are added.
- Not triggered when the check ended the game.
- With no Afghan blocks in supply, the owner chooses blocks from play to move.
- Kabul's ruler is recalculated.

### 4. Charles Stoddart

Intelligence 1, Afghan prize. Icons: spy. Actions: gift, move.

- Play: resolves in this order: 1 spy on Kabul court cards.
- Offers exactly: gift (2, 4 or 6), move up to 1; one of them per turn.
- In court: hand limit rises by 1.
- Betrayed: the betrayer may take it as an Afghan prize, changing loyalty if needed.

### 5. Shah Shujah Durrani

Political 1, Afghan prize. Icons: tribe. Actions: build.

**Claim of Ancient Lineage:** When you take the tax action, act as if you rule every region.

- Play: resolves in this order: 1 tribe in Kabul.
- Offers exactly: build up to 3; one of them per turn.
- In court: court limit rises by 1.
- Discarding it as the owner's last Kabul political card removes the owner's tribes in Kabul; losing the last tribe in Kabul discards it.
- Betrayed: the betrayer may take it as an Afghan prize, changing loyalty if needed.
- Can tax a player who has any court card, whatever its region.
- Cannot tax a player with an empty court.
- Tax shelter still applies.
- Gives no right to build, and collects no bribes.
- Applies to a tax action taken with any of the owner's cards.

### 6. Aminullah Khan Logari

Political 1, Afghan patriot. Icons: tribe, army, spy. Actions: build, battle.

- Play: resolves in this order: 1 tribe in Kabul; 1 Afghan army in Kabul; 1 spy on Kabul court cards.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes Afghan, this card stays and counts as 1 influence.
- Offers exactly: build up to 3, battle up to 1; one of them per turn.
- In court: court limit rises by 1.
- Discarding it as the owner's last Kabul political card removes the owner's tribes in Kabul; losing the last tribe in Kabul discards it.
- Betrayed: no prize is offered.

### 7. Dost Mohammad

Political 2. Icons: tribe, tribe, army, spy. Actions: none.

- Play: resolves in this order: 2 tribes in Kabul; 1 loyalty-coloured army in Kabul; 1 spy on Kabul court cards.
- Offers no action.
- In court: court limit rises by 2.
- Discarding it as the owner's last Kabul political card removes the owner's tribes in Kabul; losing the last tribe in Kabul discards it.
- Betrayed: no prize is offered.

### 8. Kabul Bazaar

Economic 2. Icons: road, road, spy, favored political. Actions: tax.

- Play: resolves in this order: 2 loyalty-coloured roads on borders of Kabul; 1 spy on Kabul court cards; favored suit becomes political.
- Offers exactly: tax up to 2; one of them per turn.
- In court: shelters 2 more rupees from tax.
- Betrayed: no prize is offered.

### 9. Afghan Handicrafts

Economic 1. Icons: road. Actions: tax, move.

- Play: resolves in this order: 1 loyalty-coloured road on borders of Kabul.
- Offers exactly: tax up to 1, move up to 1; one of them per turn.
- In court: shelters 1 more rupee from tax.
- Betrayed: no prize is offered.

### 10. Balkh Arsenic Mine

Economic 1, Afghan prize. Icons: road, favored military. Actions: build, betray.

- Play: resolves in this order: 1 loyalty-coloured road on borders of Kabul; favored suit becomes military.
- Offers exactly: build up to 3, betray (cost 2); one of them per turn.
- In court: shelters 1 more rupee from tax.
- Betrayed: the betrayer may take it as an Afghan prize, changing loyalty if needed.

### 11. Lapis Lazuli Mine

Economic 2, Afghan patriot. Icons: road, road. Actions: tax, gift.

- Play: resolves in this order: 2 Afghan roads on borders of Kabul.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes Afghan, this card stays and counts as 1 influence.
- Offers exactly: tax up to 2, gift (2, 4 or 6); one of them per turn.
- In court: shelters 2 more rupees from tax.
- Betrayed: no prize is offered.

### 12. City of Ghazni

Economic 3. Icons: road, road, road, army. Actions: gift.

- Play: resolves in this order: 3 loyalty-coloured roads on borders of Kabul; 1 loyalty-coloured army in Kabul.
- Offers exactly: gift (2, 4 or 6); one of them per turn.
- In court: shelters 3 more rupees from tax.
- Betrayed: no prize is offered.

### 13. Ghilzai Nomads

Economic 2, Russian prize. Icons: road, road. Actions: tax, move.

- Play: resolves in this order: 2 loyalty-coloured roads on borders of Kabul.
- Offers exactly: tax up to 2, move up to 2; one of them per turn.
- In court: shelters 2 more rupees from tax.
- Betrayed: the betrayer may take it as a Russian prize, changing loyalty if needed.

### 14. Money Lenders

Economic 2. Icons: road, road, leverage. Actions: gift, build.

- Play: resolves in this order: 2 loyalty-coloured roads on borders of Kabul; take 2 rupees.
- Offers exactly: gift (2, 4 or 6), build up to 3; one of them per turn.
- In court: shelters 2 more rupees from tax.
- Leaving the court costs its owner 2 rupees; with 0 rupees the owner discards 2 other cards.
- Betrayed: no prize is offered.

### 15. Durrani Royal Guard

Military 1. Icons: army. Actions: betray.

**Bodyguards:** Your political cards cannot be targets of the betray action.

- Play: resolves in this order: 1 loyalty-coloured army in Kabul.
- Offers exactly: betray (cost 2); one of them per turn.
- In court: adds 1 to the final tie-break.
- Betrayed: no prize is offered.
- No player, including the owner, can betray the owner's political cards.
- The owner's non-political cards, including this one, can be betrayed.
- Protection ends as soon as this card leaves the court.

### 16. Bala Hissar

Military 1. Icons: army. Actions: tax, betray.

- Play: resolves in this order: 1 loyalty-coloured army in Kabul.
- Offers exactly: tax up to 1, betray (cost 2); one of them per turn.
- In court: adds 1 to the final tie-break.
- Betrayed: no prize is offered.

### 17. Citadel of Ghazni

Military 1. Icons: army. Actions: build.

**Citadel:** Your tribes in Kabul cannot be attacked.

- Play: resolves in this order: 1 loyalty-coloured army in Kabul.
- Offers exactly: build up to 3; one of them per turn.
- In court: adds 1 to the final tie-break.
- Betrayed: no prize is offered.
- A battle in Kabul cannot select the owner's tribes.
- The owner's tribes in other regions can be selected.
- Riots in Kabul and Rebuke still remove the tribes.

## Punjab

### 18. Harry Flashman

Intelligence 1. Icons: spy. Actions: gift, betray.

- Play: resolves in this order: 1 spy on Punjab court cards.
- Offers exactly: gift (2, 4 or 6), betray (cost 2); one of them per turn.
- In court: hand limit rises by 1.
- Betrayed: no prize is offered.

### 19. Eldred Pottinger

Intelligence 2, British patriot, Russian prize. Icons: spy, spy, favored economic. Actions: move, betray.

- Play: resolves in this order: 2 spies on Punjab court cards; favored suit becomes economic.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes British, this card stays and counts as 1 influence.
- Offers exactly: move up to 2, betray (cost 2); one of them per turn.
- In court: hand limit rises by 2.
- Betrayed: the betrayer may take it as a Russian prize, changing loyalty if needed.

### 20. Henry Rawlinson

Intelligence 1, British patriot, Russian prize. Icons: spy, favored economic. Actions: gift, move.

- Play: resolves in this order: 1 spy on Punjab court cards; favored suit becomes economic.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes British, this card stays and counts as 1 influence.
- Offers exactly: gift (2, 4 or 6), move up to 1; one of them per turn.
- In court: hand limit rises by 1.
- Betrayed: the betrayer may take it as a Russian prize, changing loyalty if needed.

### 21. Alexander Burnes

Intelligence 2, Afghan prize. Icons: spy, spy. Actions: move.

**Strange Bedfellows:** For spy travel, you treat cards that share a region as adjacent.

- Play: resolves in this order: 2 spies on Punjab court cards.
- Offers exactly: move up to 2; one of them per turn.
- In court: hand limit rises by 2.
- Betrayed: the betrayer may take it as an Afghan prize, changing loyalty if needed.
- One move takes a spy between any two cards of the same region.
- Normal neighbours remain adjacent.
- With Well-Connected, one doubled move may combine a region hop and a normal step.
- Does not apply to other players' spies.

### 22. George Hayward

Intelligence 1, British patriot, Russian prize. Icons: spy, favored political. Actions: move, gift.

- Play: resolves in this order: 1 spy on Punjab court cards; favored suit becomes political.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes British, this card stays and counts as 1 influence.
- Offers exactly: move up to 1, gift (2, 4 or 6); one of them per turn.
- In court: hand limit rises by 1.
- Betrayed: the betrayer may take it as a Russian prize, changing loyalty if needed.

### 23. Henry Pottinger

Intelligence 1, British patriot, Russian prize. Icons: spy, favored economic. Actions: battle, move.

- Play: resolves in this order: 1 spy on Punjab court cards; favored suit becomes economic.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes British, this card stays and counts as 1 influence.
- Offers exactly: battle up to 1, move up to 1; one of them per turn.
- In court: hand limit rises by 1.
- Betrayed: the betrayer may take it as a Russian prize, changing loyalty if needed.

### 24. Ranjit Singh

Political 2. Icons: tribe, tribe, army. Actions: betray.

**Civil Service Reforms:** You do not pay bribes when taking hostage actions.

- Play: resolves in this order: 2 tribes in Punjab; 1 loyalty-coloured army in Punjab.
- Offers exactly: betray (cost 2); one of them per turn.
- In court: court limit rises by 2.
- Discarding it as the owner's last Punjab political card removes the owner's tribes in Punjab; losing the last tribe in Punjab discards it.
- Betrayed: no prize is offered.
- A hostage card is used with no bribe prompt.
- Playing a card into a region ruled by someone else still costs a bribe.

### 25. Josiah Harlan

Political 1, Afghan patriot, British prize. Icons: tribe. Actions: tax.

- Play: resolves in this order: 1 tribe in Punjab.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes Afghan, this card stays and counts as 1 influence.
- Offers exactly: tax up to 1; one of them per turn.
- In court: court limit rises by 1.
- Discarding it as the owner's last Punjab political card removes the owner's tribes in Punjab; losing the last tribe in Punjab discards it.
- Betrayed: the betrayer may take it as a British prize, changing loyalty if needed.

### 26. Paolo Avitabile

Political 1, Afghan prize. Icons: tribe, army. Actions: betray.

- Play: resolves in this order: 1 tribe in Punjab; 1 loyalty-coloured army in Punjab.
- Offers exactly: betray (cost 2); one of them per turn.
- In court: court limit rises by 1.
- Discarding it as the owner's last Punjab political card removes the owner's tribes in Punjab; losing the last tribe in Punjab discards it.
- Betrayed: the betrayer may take it as an Afghan prize, changing loyalty if needed.

### 27. Maqpon Dynasty

Political 1. Icons: tribe, leverage. Actions: build.

- Play: resolves in this order: 1 tribe in Punjab; take 2 rupees.
- Offers exactly: build up to 3; one of them per turn.
- In court: court limit rises by 1.
- Discarding it as the owner's last Punjab political card removes the owner's tribes in Punjab; losing the last tribe in Punjab discards it.
- Leaving the court costs its owner 2 rupees; with 0 rupees the owner discards 2 other cards.
- Betrayed: no prize is offered.

### 28. Anarkali Bazaar

Economic 1, Afghan prize. Icons: road, spy. Actions: tax, build.

- Play: resolves in this order: 1 loyalty-coloured road on borders of Punjab; 1 spy on Punjab court cards.
- Offers exactly: tax up to 1, build up to 3; one of them per turn.
- In court: shelters 1 more rupee from tax.
- Betrayed: the betrayer may take it as an Afghan prize, changing loyalty if needed.

### 29. Khyber Pass

Economic 2. Icons: road, road. Actions: tax, move.

- Play: resolves in this order: 2 loyalty-coloured roads on borders of Punjab.
- Offers exactly: tax up to 2, move up to 2; one of them per turn.
- In court: shelters 2 more rupees from tax.
- Betrayed: no prize is offered.

### 30. Sikh Merchants in Lahore

Economic 1. Icons: road, spy, leverage. Actions: tax, gift.

- Play: resolves in this order: 1 loyalty-coloured road on borders of Punjab; 1 spy on Punjab court cards; take 2 rupees.
- Offers exactly: tax up to 1, gift (2, 4 or 6); one of them per turn.
- In court: shelters 1 more rupee from tax.
- Leaving the court costs its owner 2 rupees; with 0 rupees the owner discards 2 other cards.
- Betrayed: no prize is offered.

### 31. Company Weapons

Military 1. Icons: army, favored intelligence. Actions: tax, betray.

- Play: resolves in this order: 1 loyalty-coloured army in Punjab; favored suit becomes intelligence.
- Offers exactly: tax up to 1, betray (cost 2); one of them per turn.
- In court: adds 1 to the final tie-break.
- Betrayed: no prize is offered.

### 32. Army of the Indus

Military 3, British patriot, Afghan prize. Icons: army, army, army. Actions: move.

- Play: resolves in this order: 3 British armies in Punjab.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes British, this card stays and counts as 1 influence.
- Offers exactly: move up to 3; one of them per turn.
- In court: adds 3 to the final tie-break.
- Betrayed: the betrayer may take it as an Afghan prize, changing loyalty if needed.

### 33. Zorawar Singh Kahluria

Military 2. Icons: army, army. Actions: battle, gift.

- Play: resolves in this order: 2 loyalty-coloured armies in Punjab.
- Offers exactly: battle up to 2, gift (2, 4 or 6); one of them per turn.
- In court: adds 2 to the final tie-break.
- Betrayed: no prize is offered.

### 34. Sindhi Warriors

Military 1, British prize. Icons: army, favored economic. Actions: battle, move, betray.

- Play: resolves in this order: 1 loyalty-coloured army in Punjab; favored suit becomes economic.
- Offers exactly: battle up to 1, move up to 1, betray (cost 2); one of them per turn.
- In court: adds 1 to the final tie-break.
- Betrayed: the betrayer may take it as a British prize, changing loyalty if needed.

### 35. Hari Singh Nalwa

Military 2. Icons: army, army, favored political. Actions: battle, move.

- Play: resolves in this order: 2 loyalty-coloured armies in Punjab; favored suit becomes political.
- Offers exactly: battle up to 2, move up to 2; one of them per turn.
- In court: adds 2 to the final tie-break.
- Betrayed: no prize is offered.

### 36. Bengal Native Infantry

Military 1, British patriot, Afghan prize. Icons: army, favored intelligence. Actions: battle, betray.

- Play: resolves in this order: 1 British army in Punjab; favored suit becomes intelligence.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes British, this card stays and counts as 1 influence.
- Offers exactly: battle up to 1, betray (cost 2); one of them per turn.
- In court: adds 1 to the final tie-break.
- Betrayed: the betrayer may take it as an Afghan prize, changing loyalty if needed.

### 37. Seaforth Highlanders

Military 1, British patriot, Afghan prize. Icons: army, favored political. Actions: battle, move.

- Play: resolves in this order: 1 British army in Punjab; favored suit becomes political.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes British, this card stays and counts as 1 influence.
- Offers exactly: battle up to 1, move up to 1; one of them per turn.
- In court: adds 1 to the final tie-break.
- Betrayed: the betrayer may take it as an Afghan prize, changing loyalty if needed.

### 38. Akali Sikhs

Military 2, British prize. Icons: army, army. Actions: battle.

- Play: resolves in this order: 2 loyalty-coloured armies in Punjab.
- Offers exactly: battle up to 2; one of them per turn.
- In court: adds 2 to the final tie-break.
- Betrayed: the betrayer may take it as a British prize, changing loyalty if needed.

## Kandahar

### 39. William Moorcroft

Intelligence 1. Icons: spy. Actions: move, battle.

- Play: resolves in this order: 1 spy on Kandahar court cards.
- Offers exactly: move up to 1, battle up to 1; one of them per turn.
- In court: hand limit rises by 1.
- Betrayed: no prize is offered.

### 40. William Hay Macnaghten

Intelligence 2, British patriot, Afghan prize. Icons: spy, spy, leverage. Actions: tax, move.

- Play: resolves in this order: 2 spies on Kandahar court cards; take 2 rupees.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes British, this card stays and counts as 1 influence.
- Offers exactly: tax up to 2, move up to 2; one of them per turn.
- In court: hand limit rises by 2.
- Leaving the court costs its owner 2 rupees; with 0 rupees the owner discards 2 other cards.
- Betrayed: the betrayer may take it as an Afghan prize, changing loyalty if needed.

### 41. Charles Masson

Intelligence 2. Icons: spy, spy. Actions: build.

**Safe House:** When another player removes your spy in battle, you may place it on this card instead.

- Play: resolves in this order: 2 spies on Kandahar court cards.
- Offers exactly: build up to 3; one of them per turn.
- In court: hand limit rises by 2.
- Betrayed: no prize is offered.
- The owner is asked once per spy removed in battle, and may decline.
- A spy removed from this card may return to it.
- Not offered when the spy was lost to a discard or betrayal.
- An owner of both Safe Houses chooses which one.

### 42. Barakzai Sadars

Political 1, Afghan patriot, Afghan prize. Icons: tribe, leverage, favored economic. Actions: build.

**Charismatic Courtiers:** You do not pay bribes when playing cards.

- Play: resolves in this order: 1 tribe in Kandahar; take 2 rupees; favored suit becomes economic.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes Afghan, this card stays and counts as 1 influence.
- Offers exactly: build up to 3; one of them per turn.
- In court: court limit rises by 1.
- Discarding it as the owner's last Kandahar political card removes the owner's tribes in Kandahar; losing the last tribe in Kandahar discards it.
- Leaving the court costs its owner 2 rupees; with 0 rupees the owner discards 2 other cards.
- Betrayed: the betrayer may take it as an Afghan prize, changing loyalty if needed.
- A card is played into a region ruled by someone else with no bribe prompt.
- A hostage card still costs a bribe.

### 43. Giljee Nobles

Political 1, Afghan prize. Icons: tribe, army. Actions: battle.

**Blackmail:** At start of turn, you may place a spy on any Kandahar court card without a spy.

- Play: resolves in this order: 1 tribe in Kandahar; 1 loyalty-coloured army in Kandahar.
- Offers exactly: battle up to 1; one of them per turn.
- In court: court limit rises by 1.
- Discarding it as the owner's last Kandahar political card removes the owner's tribes in Kandahar; losing the last tribe in Kandahar discards it.
- Betrayed: the betrayer may take it as an Afghan prize, changing loyalty if needed.
- Offered at the start of the owner's turn only, and may be declined.
- A Kandahar card holding any player's spy is not a target.
- Not offered when every Kandahar court card has a spy.
- Costs no action.

### 44. Baluchi Chiefs

Political 1, Russian prize. Icons: tribe, army. Actions: build, tax.

- Play: resolves in this order: 1 tribe in Kandahar; 1 loyalty-coloured army in Kandahar.
- Offers exactly: build up to 3, tax up to 1; one of them per turn.
- In court: court limit rises by 1.
- Discarding it as the owner's last Kandahar political card removes the owner's tribes in Kandahar; losing the last tribe in Kandahar discards it.
- Betrayed: the betrayer may take it as a Russian prize, changing loyalty if needed.

### 45. Haji Khan Kakar

Political 1. Icons: tribe, army. Actions: betray, gift.

- Play: resolves in this order: 1 tribe in Kandahar; 1 loyalty-coloured army in Kandahar.
- Offers exactly: betray (cost 2), gift (2, 4 or 6); one of them per turn.
- In court: court limit rises by 1.
- Discarding it as the owner's last Kandahar political card removes the owner's tribes in Kandahar; losing the last tribe in Kandahar discards it.
- Betrayed: no prize is offered.

### 46. Bank

Economic 2. Icons: road, road, leverage, favored intelligence. Actions: gift.

- Play: resolves in this order: 2 loyalty-coloured roads on borders of Kandahar; take 2 rupees; favored suit becomes intelligence.
- Offers exactly: gift (2, 4 or 6); one of them per turn.
- In court: shelters 2 more rupees from tax.
- Leaving the court costs its owner 2 rupees; with 0 rupees the owner discards 2 other cards.
- Betrayed: no prize is offered.

### 47. Bolan Pass

Economic 2, Russian prize. Icons: road, road, army. Actions: gift, move.

- Play: resolves in this order: 2 loyalty-coloured roads on borders of Kandahar; 1 loyalty-coloured army in Kandahar.
- Offers exactly: gift (2, 4 or 6), move up to 2; one of them per turn.
- In court: shelters 2 more rupees from tax.
- Betrayed: the betrayer may take it as a Russian prize, changing loyalty if needed.

### 48. Fruit Markets

Economic 1. Icons: road, favored political. Actions: move, build.

- Play: resolves in this order: 1 loyalty-coloured road on borders of Kandahar; favored suit becomes political.
- Offers exactly: move up to 1, build up to 3; one of them per turn.
- In court: shelters 1 more rupee from tax.
- Betrayed: no prize is offered.

### 49. Kandahari Markets

Economic 1. Icons: road, favored political. Actions: tax, build.

- Play: resolves in this order: 1 loyalty-coloured road on borders of Kandahar; favored suit becomes political.
- Offers exactly: tax up to 1, build up to 3; one of them per turn.
- In court: shelters 1 more rupee from tax.
- Betrayed: no prize is offered.

### 50. British Regulars

Military 2, British patriot, Russian prize. Icons: army, army. Actions: battle, move.

- Play: resolves in this order: 2 British armies in Kandahar.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes British, this card stays and counts as 1 influence.
- Offers exactly: battle up to 2, move up to 2; one of them per turn.
- In court: adds 2 to the final tie-break.
- Betrayed: the betrayer may take it as a Russian prize, changing loyalty if needed.

### 51. Sir John Keane

Military 1, British patriot, Russian prize. Icons: army. Actions: battle.

**Indian Supplies:** Your armies may move without a road.

- Play: resolves in this order: 1 British army in Kandahar.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes British, this card stays and counts as 1 influence.
- Offers exactly: battle up to 1; one of them per turn.
- In court: adds 1 to the final tie-break.
- Betrayed: the betrayer may take it as a Russian prize, changing loyalty if needed.
- A loyal army crosses a border that has no road.
- With Nationalism, the owner's tribes also move without a road.
- Regions that share no border remain unreachable in one move.

### 52. Pashtun Mercenary

Military 1. Icons: army, favored political. Actions: battle, tax.

- Play: resolves in this order: 1 loyalty-coloured army in Kandahar; favored suit becomes political.
- Offers exactly: battle up to 1, tax up to 1; one of them per turn.
- In court: adds 1 to the final tie-break.
- Betrayed: no prize is offered.

### 53. Jezail Sharpshooters

Military 2, Russian prize. Icons: army, army, spy. Actions: betray.

- Play: resolves in this order: 2 loyalty-coloured armies in Kandahar; 1 spy on Kandahar court cards.
- Offers exactly: betray (cost 2); one of them per turn.
- In court: adds 2 to the final tie-break.
- Betrayed: the betrayer may take it as a Russian prize, changing loyalty if needed.

## Herat

### 54. Herati Bandits

Intelligence 1. Icons: spy, leverage. Actions: tax.

**Blackmail:** At start of turn, you may place a spy on any Herat court card without a spy.

- Play: resolves in this order: 1 spy on Herat court cards; take 2 rupees.
- Offers exactly: tax up to 1; one of them per turn.
- In court: hand limit rises by 1.
- Leaving the court costs its owner 2 rupees; with 0 rupees the owner discards 2 other cards.
- Betrayed: no prize is offered.
- Offered at the start of the owner's turn only, and may be declined.
- A Herat card holding any player's spy is not a target.
- An owner of both Blackmail cards gets one placement for each.

### 55. Hazara Chiefs

Political 1. Icons: tribe, army. Actions: battle, tax, move.

- Play: resolves in this order: 1 tribe in Herat; 1 loyalty-coloured army in Herat.
- Offers exactly: battle up to 1, tax up to 1, move up to 1; one of them per turn.
- In court: court limit rises by 1.
- Discarding it as the owner's last Herat political card removes the owner's tribes in Herat; losing the last tribe in Herat discards it.
- Betrayed: no prize is offered.

### 56. Yar Mohammad Alikozai

Political 2, Afghan prize. Icons: tribe, tribe, favored political. Actions: betray.

**Well-Connected:** Your spies may double their distance moved when using a move action.

- Play: resolves in this order: 2 tribes in Herat; favored suit becomes political.
- Offers exactly: betray (cost 2); one of them per turn.
- In court: court limit rises by 2.
- Discarding it as the owner's last Herat political card removes the owner's tribes in Herat; losing the last tribe in Herat discards it.
- Betrayed: the betrayer may take it as an Afghan prize, changing loyalty if needed.
- One move takes a spy one or two cards along the track.
- A rank 2 move action takes a single spy up to four cards.
- Armies are unaffected.

### 57. Exiled Durrani Nobility

Political 1, British prize. Icons: tribe. Actions: betray, move.

- Play: resolves in this order: 1 tribe in Herat.
- Offers exactly: betray (cost 2), move up to 1; one of them per turn.
- In court: court limit rises by 1.
- Discarding it as the owner's last Herat political card removes the owner's tribes in Herat; losing the last tribe in Herat discards it.
- Betrayed: the betrayer may take it as a British prize, changing loyalty if needed.

### 58. Ishaqzai Chiefs

Political 1, Afghan patriot. Icons: tribe, favored economic. Actions: gift, build.

- Play: resolves in this order: 1 tribe in Herat; favored suit becomes economic.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes Afghan, this card stays and counts as 1 influence.
- Offers exactly: gift (2, 4 or 6), build up to 3; one of them per turn.
- In court: court limit rises by 1.
- Discarding it as the owner's last Herat political card removes the owner's tribes in Herat; losing the last tribe in Herat discards it.
- Betrayed: no prize is offered.

### 59. Tajik Warband

Military 2. Icons: army, army. Actions: betray, battle.

- Play: resolves in this order: 2 loyalty-coloured armies in Herat.
- Offers exactly: betray (cost 2), battle up to 2; one of them per turn.
- In court: adds 2 to the final tie-break.
- Betrayed: no prize is offered.

### 60. Nomadic Warlord

Military 1, Russian prize. Icons: army. Actions: tax, gift, battle.

- Play: resolves in this order: 1 loyalty-coloured army in Herat.
- Offers exactly: tax up to 1, gift (2, 4 or 6), battle up to 1; one of them per turn.
- In court: adds 1 to the final tie-break.
- Betrayed: the betrayer may take it as a Russian prize, changing loyalty if needed.

### 61. Karakul Sheep

Economic 2. Icons: road, road. Actions: tax.

- Play: resolves in this order: 2 loyalty-coloured roads on borders of Herat.
- Offers exactly: tax up to 2; one of them per turn.
- In court: shelters 2 more rupees from tax.
- Betrayed: no prize is offered.

### 62. Qanat System

Economic 1. Icons: road, favored political. Actions: gift, build.

- Play: resolves in this order: 1 loyalty-coloured road on borders of Herat; favored suit becomes political.
- Offers exactly: gift (2, 4 or 6), build up to 3; one of them per turn.
- In court: shelters 1 more rupee from tax.
- Betrayed: no prize is offered.

### 63. Farah Road

Economic 3. Icons: road, road, road. Actions: move.

- Play: resolves in this order: 3 loyalty-coloured roads on borders of Herat.
- Offers exactly: move up to 3; one of them per turn.
- In court: shelters 3 more rupees from tax.
- Betrayed: no prize is offered.

### 64. Opium Fields

Economic 2. Icons: road, road, spy, favored military. Actions: tax.

- Play: resolves in this order: 2 loyalty-coloured roads on borders of Herat; 1 spy on Herat court cards; favored suit becomes military.
- Offers exactly: tax up to 2; one of them per turn.
- In court: shelters 2 more rupees from tax.
- Betrayed: no prize is offered.

### 65. Minaret of Jam

Economic 1. Icons: road, army. Actions: battle, tax, move.

- Play: resolves in this order: 1 loyalty-coloured road on borders of Herat; 1 loyalty-coloured army in Herat.
- Offers exactly: battle up to 1, tax up to 1, move up to 1; one of them per turn.
- In court: shelters 1 more rupee from tax.
- Betrayed: no prize is offered.

### 66. Baluchi Smugglers

Economic 2, Afghan prize. Icons: road, road, army. Actions: battle.

**Herat Influence:** You do not pay for Herat cards in the market.

- Play: resolves in this order: 2 loyalty-coloured roads on borders of Herat; 1 loyalty-coloured army in Herat.
- Offers exactly: battle up to 2; one of them per turn.
- In court: shelters 2 more rupees from tax.
- Betrayed: the betrayer may take it as an Afghan prize, changing loyalty if needed.
- A Herat card in the last column costs 0, and no rupees are placed on other cards.
- Cards to its left can still be bought this turn.
- The purchase still uses an action.
- Rupees on the bought card are still collected.
- Free also when military is favored.

### 67. Wheat Fields

Economic 2. Icons: road. Actions: move, gift.

- Play: resolves in this order: 1 loyalty-coloured road on borders of Herat.
- Offers exactly: move up to 2, gift (2, 4 or 6); one of them per turn.
- In court: shelters 2 more rupees from tax.
- Betrayed: no prize is offered.

## Persia

### 68. Ghaem Magham Farahani

Intelligence 2. Icons: spy, spy, army. Actions: tax.

**Persian Influence:** You do not pay for Persia cards in the market.

- Play: resolves in this order: 2 spies on Persia court cards; 1 loyalty-coloured army in Persia.
- Offers exactly: tax up to 2; one of them per turn.
- In court: hand limit rises by 2.
- Betrayed: no prize is offered.
- A Persia card costs 0 in any column, and no rupees are placed.
- The Riots in Persia event is not a Persia card and costs its normal price.
- The purchase still uses an action.

### 69. Count Ivan Simonich

Intelligence 2, Russian patriot, British prize. Icons: spy, spy. Actions: battle, move.

- Play: resolves in this order: 2 spies on Persia court cards.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes Russian, this card stays and counts as 1 influence.
- Offers exactly: battle up to 2, move up to 2; one of them per turn.
- In court: hand limit rises by 2.
- Betrayed: the betrayer may take it as a British prize, changing loyalty if needed.

### 70. Alexander Griboyedov

Intelligence 2, Russian patriot, Afghan prize. Icons: spy, spy. Actions: move.

**Russian Influence:** You do not pay for Russian Patriots in the market.

- Play: resolves in this order: 2 spies on Persia court cards.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes Russian, this card stays and counts as 1 influence.
- Offers exactly: move up to 2; one of them per turn.
- In court: hand limit rises by 2.
- Betrayed: the betrayer may take it as an Afghan prize, changing loyalty if needed.
- A Russian patriot costs 0 in any column, and no rupees are placed.
- A card whose prize is Russian but which is not a Russian patriot costs its normal price.
- The purchase still uses an action.

### 71. Joseph Wolff

Intelligence 1, British patriot, Afghan prize. Icons: spy. Actions: move, gift.

- Play: resolves in this order: 1 spy on Persia court cards.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes British, this card stays and counts as 1 influence.
- Offers exactly: move up to 1, gift (2, 4 or 6); one of them per turn.
- In court: hand limit rises by 1.
- Betrayed: the betrayer may take it as an Afghan prize, changing loyalty if needed.

### 72. Claude Wade

Intelligence 2, Russian prize. Icons: spy, spy. Actions: move.

**Safe House:** When another player removes your spy in battle, you may place it on this card instead.

- Play: resolves in this order: 2 spies on Persia court cards.
- Offers exactly: move up to 2; one of them per turn.
- In court: hand limit rises by 2.
- Betrayed: the betrayer may take it as a Russian prize, changing loyalty if needed.
- Same tests as Charles Masson (41).
- With both Safe Houses in different courts, each owner is asked only about their own spies.

### 73. Jean-François Allard

Intelligence 1, British prize. Icons: spy, favored military. Actions: build, battle.

- Play: resolves in this order: 1 spy on Persia court cards; favored suit becomes military.
- Offers exactly: build up to 3, battle up to 1; one of them per turn.
- In court: hand limit rises by 1.
- Betrayed: the betrayer may take it as a British prize, changing loyalty if needed.

### 74. Hajj Mirza Aghasi

Political 1, Afghan patriot, Russian prize. Icons: tribe, favored intelligence. Actions: betray, battle.

- Play: resolves in this order: 1 tribe in Persia; favored suit becomes intelligence.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes Afghan, this card stays and counts as 1 influence.
- Offers exactly: betray (cost 2), battle up to 1; one of them per turn.
- In court: court limit rises by 1.
- Discarding it as the owner's last Persia political card removes the owner's tribes in Persia; losing the last tribe in Persia discards it.
- Betrayed: the betrayer may take it as a Russian prize, changing loyalty if needed.

### 75. Abbas Mirza

Political 1. Icons: tribe, army. Actions: tax, battle.

- Play: resolves in this order: 1 tribe in Persia; 1 loyalty-coloured army in Persia.
- Offers exactly: tax up to 1, battle up to 1; one of them per turn.
- In court: court limit rises by 1.
- Discarding it as the owner's last Persia political card removes the owner's tribes in Persia; losing the last tribe in Persia discards it.
- Betrayed: no prize is offered.

### 76. Fath-Ali Shah

Political 2. Icons: tribe, tribe, favored intelligence. Actions: none.

- Play: resolves in this order: 2 tribes in Persia; favored suit becomes intelligence.
- Offers no action.
- In court: court limit rises by 2.
- Discarding it as the owner's last Persia political card removes the owner's tribes in Persia; losing the last tribe in Persia discards it.
- Betrayed: no prize is offered.

### 77. Mohammad Shah

Political 1. Icons: tribe, army, favored intelligence. Actions: build, betray.

- Play: resolves in this order: 1 tribe in Persia; 1 loyalty-coloured army in Persia; favored suit becomes intelligence.
- Offers exactly: build up to 3, betray (cost 2); one of them per turn.
- In court: court limit rises by 1.
- Discarding it as the owner's last Persia political card removes the owner's tribes in Persia; losing the last tribe in Persia discards it.
- Betrayed: no prize is offered.

### 78. Civic Improvements

Economic 2. Icons: road, road, leverage, favored intelligence. Actions: build.

**Infrastructure:** After you take the build action, place one additional block in a legal space.

- Play: resolves in this order: 2 loyalty-coloured roads on borders of Persia; take 2 rupees; favored suit becomes intelligence.
- Offers exactly: build up to 3; one of them per turn.
- In court: shelters 2 more rupees from tax.
- Leaving the court costs its owner 2 rupees; with 0 rupees the owner discards 2 other cards.
- Betrayed: no prize is offered.
- Works with a build action taken on any of the owner's cards.
- The extra block is free and goes to a region the owner rules, or one of its borders.
- With Nation Building the extra is still one block.

### 79. Persian Slave Markets

Economic 1, British prize. Icons: road, spy, leverage. Actions: tax, move.

- Play: resolves in this order: 1 loyalty-coloured road on borders of Persia; 1 spy on Persia court cards; take 2 rupees.
- Offers exactly: tax up to 1, move up to 1; one of them per turn.
- In court: shelters 1 more rupee from tax.
- Leaving the court costs its owner 2 rupees; with 0 rupees the owner discards 2 other cards.
- Betrayed: the betrayer may take it as a British prize, changing loyalty if needed.

### 80. Anglo-Persian Trade

Economic 1, British patriot, Russian prize. Icons: road, leverage. Actions: tax, build.

- Play: resolves in this order: 1 British road on borders of Persia; take 2 rupees.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes British, this card stays and counts as 1 influence.
- Offers exactly: tax up to 1, build up to 3; one of them per turn.
- In court: shelters 1 more rupee from tax.
- Leaving the court costs its owner 2 rupees; with 0 rupees the owner discards 2 other cards.
- Betrayed: the betrayer may take it as a Russian prize, changing loyalty if needed.

### 81. Russo-Persian Trade

Economic 2, Russian patriot, British prize. Icons: road, road, leverage. Actions: tax, build.

- Play: resolves in this order: 2 Russian roads on borders of Persia; take 2 rupees.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes Russian, this card stays and counts as 1 influence.
- Offers exactly: tax up to 2, build up to 3; one of them per turn.
- In court: shelters 2 more rupees from tax.
- Leaving the court costs its owner 2 rupees; with 0 rupees the owner discards 2 other cards.
- Betrayed: the betrayer may take it as a British prize, changing loyalty if needed.

### 82. Persian Army

Military 2. Icons: army, army, favored intelligence. Actions: gift, battle.

- Play: resolves in this order: 2 loyalty-coloured armies in Persia; favored suit becomes intelligence.
- Offers exactly: gift (2, 4 or 6), battle up to 2; one of them per turn.
- In court: adds 2 to the final tie-break.
- Betrayed: no prize is offered.

### 83. Shah’s Guard

Military 1. Icons: army, spy. Actions: tax.

**Bodyguards:** Your political cards cannot be targets of the betray action.

- Play: resolves in this order: 1 loyalty-coloured army in Persia; 1 spy on Persia court cards.
- Offers exactly: tax up to 1; one of them per turn.
- In court: adds 1 to the final tie-break.
- Betrayed: no prize is offered.
- Same tests as Durrani Royal Guard (15).
- A player with both keeps the protection when one is discarded.

### 84. Russian Regulars

Military 2, Russian patriot, Afghan prize. Icons: army, army, favored economic. Actions: battle.

- Play: resolves in this order: 2 Russian armies in Persia; favored suit becomes economic.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes Russian, this card stays and counts as 1 influence.
- Offers exactly: battle up to 2; one of them per turn.
- In court: adds 2 to the final tie-break.
- Betrayed: the betrayer may take it as an Afghan prize, changing loyalty if needed.

## Transcaspia

### 85. Bukharan Jews

Intelligence 1, British prize. Icons: spy, leverage, favored economic. Actions: gift, build.

- Play: resolves in this order: 1 spy on Transcaspia court cards; take 2 rupees; favored suit becomes economic.
- Offers exactly: gift (2, 4 or 6), build up to 3; one of them per turn.
- In court: hand limit rises by 1.
- Leaving the court costs its owner 2 rupees; with 0 rupees the owner discards 2 other cards.
- Betrayed: the betrayer may take it as a British prize, changing loyalty if needed.

### 86. Jan Prosper Witkiewicz

Intelligence 2, Russian patriot. Icons: spy, spy. Actions: move, build.

- Play: resolves in this order: 2 spies on Transcaspia court cards.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes Russian, this card stays and counts as 1 influence.
- Offers exactly: move up to 2, build up to 3; one of them per turn.
- In court: hand limit rises by 2.
- Betrayed: no prize is offered.

### 87. Imperial Surveyors

Intelligence 1, Russian patriot. Icons: spy. Actions: move, gift, build.

- Play: resolves in this order: 1 spy on Transcaspia court cards.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes Russian, this card stays and counts as 1 influence.
- Offers exactly: move up to 1, gift (2, 4 or 6), build up to 3; one of them per turn.
- In court: hand limit rises by 1.
- Betrayed: no prize is offered.

### 88. Arthur Conolly

Intelligence 1, British patriot. Icons: spy. Actions: move, gift.

- Play: resolves in this order: 1 spy on Transcaspia court cards.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes British, this card stays and counts as 1 influence.
- Offers exactly: move up to 1, gift (2, 4 or 6); one of them per turn.
- In court: hand limit rises by 1.
- Betrayed: no prize is offered.

### 89. Aga Mehdi

Intelligence 1, Russian patriot. Icons: spy. Actions: move, betray, battle.

- Play: resolves in this order: 1 spy on Transcaspia court cards.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes Russian, this card stays and counts as 1 influence.
- Offers exactly: move up to 1, betray (cost 2), battle up to 1; one of them per turn.
- In court: hand limit rises by 1.
- Betrayed: no prize is offered.

### 90. Nasrullah Khan

Political 1, British prize. Icons: tribe. Actions: tax, betray.

- Play: resolves in this order: 1 tribe in Transcaspia.
- Offers exactly: tax up to 1, betray (cost 2); one of them per turn.
- In court: court limit rises by 1.
- Discarding it as the owner's last Transcaspia political card removes the owner's tribes in Transcaspia; losing the last tribe in Transcaspia discards it.
- Betrayed: the betrayer may take it as a British prize, changing loyalty if needed.

### 91. Allah Quli Bahadur

Political 1, Russian prize. Icons: tribe, army, spy. Actions: betray.

**Savvy Operator:** This card is always treated as if it were in the favored suit.

- Play: resolves in this order: 1 tribe in Transcaspia; 1 loyalty-coloured army in Transcaspia; 1 spy on Transcaspia court cards.
- Offers exactly: betray (cost 2); one of them per turn.
- In court: court limit rises by 1.
- Discarding it as the owner's last Transcaspia political card removes the owner's tribes in Transcaspia; losing the last tribe in Transcaspia discards it.
- Betrayed: the betrayer may take it as a Russian prize, changing loyalty if needed.
- Its action is a bonus action under every favored suit.
- Purchase prices do not change.
- It still acts only once per turn.

### 92. Mir Murad Beg

Political 1, British prize. Icons: tribe, spy, favored military. Actions: battle, tax, move.

- Play: resolves in this order: 1 tribe in Transcaspia; 1 spy on Transcaspia court cards; favored suit becomes military.
- Offers exactly: battle up to 1, tax up to 1, move up to 1; one of them per turn.
- In court: court limit rises by 1.
- Discarding it as the owner's last Transcaspia political card removes the owner's tribes in Transcaspia; losing the last tribe in Transcaspia discards it.
- Betrayed: the betrayer may take it as a British prize, changing loyalty if needed.

### 93. Madali Khan

Political 2, British prize. Icons: tribe, tribe. Actions: battle, betray.

- Play: resolves in this order: 2 tribes in Transcaspia.
- Offers exactly: battle up to 2, betray (cost 2); one of them per turn.
- In court: court limit rises by 2.
- Discarding it as the owner's last Transcaspia political card removes the owner's tribes in Transcaspia; losing the last tribe in Transcaspia discards it.
- Betrayed: the betrayer may take it as a British prize, changing loyalty if needed.

### 94. Khivan Slave Markets

Economic 1, British prize. Icons: road, spy, leverage. Actions: tax, betray.

- Play: resolves in this order: 1 loyalty-coloured road on borders of Transcaspia; 1 spy on Transcaspia court cards; take 2 rupees.
- Offers exactly: tax up to 1, betray (cost 2); one of them per turn.
- In court: shelters 1 more rupee from tax.
- Leaving the court costs its owner 2 rupees; with 0 rupees the owner discards 2 other cards.
- Betrayed: the betrayer may take it as a British prize, changing loyalty if needed.

### 95. Supplies from Orenburg

Economic 1, Russian patriot, Afghan prize. Icons: road. Actions: tax, move.

- Play: resolves in this order: 1 Russian road on borders of Transcaspia.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes Russian, this card stays and counts as 1 influence.
- Offers exactly: tax up to 1, move up to 1; one of them per turn.
- In court: shelters 1 more rupee from tax.
- Betrayed: the betrayer may take it as an Afghan prize, changing loyalty if needed.

### 96. Panjdeh Oasis

Economic 2, British prize. Icons: road, road. Actions: tax, move.

- Play: resolves in this order: 2 loyalty-coloured roads on borders of Transcaspia.
- Offers exactly: tax up to 2, move up to 2; one of them per turn.
- In court: shelters 2 more rupees from tax.
- Betrayed: the betrayer may take it as a British prize, changing loyalty if needed.

### 97. The Ark of Bukhara

Military 1. Icons: army, favored intelligence. Actions: build.

**Citadel:** Your tribes in Transcaspia cannot be attacked.

- Play: resolves in this order: 1 loyalty-coloured army in Transcaspia; favored suit becomes intelligence.
- Offers exactly: build up to 3; one of them per turn.
- In court: adds 1 to the final tie-break.
- Betrayed: no prize is offered.
- A battle in Transcaspia cannot select the owner's tribes.
- Rebuke in Transcaspia still removes the tribes.

### 98. European Cannons

Military 3, British prize. Icons: army, army, army. Actions: gift.

- Play: resolves in this order: 3 loyalty-coloured armies in Transcaspia.
- Offers exactly: gift (2, 4 or 6); one of them per turn.
- In court: adds 3 to the final tie-break.
- Betrayed: the betrayer may take it as a British prize, changing loyalty if needed.

### 99. Cossacks

Military 1, Russian patriot, British prize. Icons: army, spy. Actions: battle.

**Irregulars:** This card is always treated as if it were in the favored suit.

- Play: resolves in this order: 1 Russian army in Transcaspia; 1 spy on Transcaspia court cards.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes Russian, this card stays and counts as 1 influence.
- Offers exactly: battle up to 1; one of them per turn.
- In court: adds 1 to the final tie-break.
- Betrayed: the betrayer may take it as a British prize, changing loyalty if needed.
- Its action is a bonus action under every favored suit.
- Purchase prices do not change unless military really is the favored suit.

### 100. Count Perovsky

Military 2, Russian patriot, British prize. Icons: army, army. Actions: battle.

- Play: resolves in this order: 2 Russian armies in Transcaspia.
- Play while loyal to another coalition: gifts, prizes and old patriots are lost, loyalty becomes Russian, this card stays and counts as 1 influence.
- Offers exactly: battle up to 2; one of them per turn.
- In court: adds 2 to the final tie-break.
- Betrayed: the betrayer may take it as a British prize, changing loyalty if needed.

## Events

### 101. Dominance Check / Dominance Check

If discarded: Resolve a Dominance Check. If successful, clear blocks from map.  
If purchased: Resolve a Dominance Check. If successful, clear blocks from map.

- Bought: resolves at once and the buyer's turn continues.
- In the leftmost column at cleanup: resolves.
- Revealed while another is in the market: one check resolves and both cards leave.
- The last of the four doubles the points.

### 102. Dominance Check / Dominance Check

If discarded: Resolve a Dominance Check. If successful, clear blocks from map.  
If purchased: Resolve a Dominance Check. If successful, clear blocks from map.

- Bought: resolves at once and the buyer's turn continues.
- In the leftmost column at cleanup: resolves.
- Revealed while another is in the market: one check resolves and both cards leave.
- The last of the four doubles the points.

### 103. Dominance Check / Dominance Check

If discarded: Resolve a Dominance Check. If successful, clear blocks from map.  
If purchased: Resolve a Dominance Check. If successful, clear blocks from map.

- Bought: resolves at once and the buyer's turn continues.
- In the leftmost column at cleanup: resolves.
- Revealed while another is in the market: one check resolves and both cards leave.
- The last of the four doubles the points.

### 104. Dominance Check / Dominance Check

If discarded: Resolve a Dominance Check. If successful, clear blocks from map.  
If purchased: Resolve a Dominance Check. If successful, clear blocks from map.

- Bought: resolves at once and the buyer's turn continues.
- In the leftmost column at cleanup: resolves.
- Revealed while another is in the market: one check resolves and both cards leave.
- The last of the four doubles the points.

### 105. [military icon] / New Tactics

If discarded: [military icon]  
If purchased: Your military cards are always considered favored until the next Dominance Check.

- Discarded: favored suit becomes military, unless Pashtunwali Values is active.
- Bought: the buyer's military cards act as bonus actions; prices do not change; other players are unaffected.

### 106. Embarrassment of Riches / Koh-i-noor Recovered

If discarded: Gifts are not worth influence until after the next Dominance Check.  
If purchased: Each of your gifts is worth an additional influence point until after the next Dominance Check.

- Discarded: gifts add 0 influence for everyone at the next check, but still count as cylinders in play.
- Bought: each of the buyer's gifts adds 2 at the next check.
- Ends after that check.

### 107. Disregard for Customs / Courtly Manners

If discarded: All ignore all bribes until the next Dominance Check.  
If purchased: You may choose to not pay bribes until the next Dominance Check.

- Discarded: nobody is asked for a bribe, for playing cards or for hostage actions.
- Bought: only the buyer may skip a bribe, and may still choose to pay it.

### 108. Failure to Impress / Rumor

If discarded: All discard all loyalty prizes.  
If purchased: Choose a player. Their patriots do not count for influence until after the next Dominance Check.

- Discarded: all prizes are lost; loyalties, gifts and patriots stay.
- Bought: the chosen player's patriots add 0 influence at the next check; prizes and gifts still count.
- A patriot played later by that player also adds 0.

### 109. Riots in Punjab / Conflict Fatigue

If discarded: Remove all tribes and armies in Punjab.  
If purchased: Coalitions require only two more blocks in order to be dominant during the next Dominance Check.

- Discarded: every tribe and army in Punjab leaves, roads stay, and each affected player is overthrown there.
- Bought: a lead of 2 blocks is dominant at the next check, for every coalition; the check after needs 4 again.

### 110. Riots in Herat / Nationalism

If discarded: Remove all tribes and armies in Herat.  
If purchased: Your tribes may move and battle as if they were armies until the next Dominance Check.

- Discarded: every tribe and army in Herat leaves, roads stay, and each affected player is overthrown there.
- Bought: the buyer's tribes move along loyal roads and count as strength in battle.
- Moving the last tribe out of a region overthrows the buyer there.

### 111. No effect. / Public Withdrawal

If discarded: No effect.  
Until discarded: This card cannot be purchased. Any money placed on this card in the market is instead removed from the game.

- Never offered for purchase.
- A rupee paid to it leaves the game, for purchases and for action costs.
- Sliding onto a space with rupees removes those rupees.
- Leftmost at cleanup: discarded with no effect.

### 112. Riots in Kabul / Nation Building

If discarded: Remove all tribes and armies in Kabul.  
If purchased: Place twice as many blocks when you take the build action until the next Dominance Check.

- Discarded: every tribe and army in Kabul leaves, roads stay, and each affected player is overthrown there.
- Bought: 2, 4 or 6 rupees place up to 2, 4 or 6 blocks.

### 113. Riots in Persia / Backing of Persian Aristocracy

If discarded: Remove all tribes and armies in Persia.  
If purchased: Take three rupees from the bank.

- Discarded: every tribe and army in Persia leaves, roads stay, and each affected player is overthrown there.
- Bought: the buyer gains 3 rupees.
- Persian Influence does not make it free.

### 114. Confidence Failure / Other Persuasive Methods

If discarded: All players must immediately discard a card from their hand.  
If purchased: Exchange your hand with another player. You may exchange an empty hand.

- Discarded: each player with cards in hand chooses one to discard; an empty hand skips.
- Bought: the two hands swap, including when either is empty; other players see only the hand sizes.
- The swap cannot be undone.

### 115. [intelligence icon] / Pashtunwali Values

If discarded: [intelligence icon]  
If purchased: Choose a suit to favor. All favored suit change impact icons are ignored until the next Dominance Check.

- Discarded: favored suit becomes intelligence.
- Bought: the chosen suit is favored at once, and suit icons on played cards and discarded events do nothing.
- After the next check the suit stays until an icon changes it.

### 116. [political icon] / Rebuke

If discarded: [political icon]  
If purchased: Remove all tribes and armies in a single region.

- Discarded: favored suit becomes political, unless Pashtunwali Values is active.
- Bought: the buyer picks one region; roads stay; every affected player, including the buyer, is overthrown there.
