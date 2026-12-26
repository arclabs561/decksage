import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import forge.GuiDesktop;
import forge.ai.ComputerUtilAbility;
import forge.ai.ComputerUtilCost;
import forge.ai.LobbyPlayerAi;
import forge.ai.PlayerControllerAi;
import forge.ai.RunawayLoop;
import forge.deck.Deck;
import forge.game.Game;
import forge.game.GameEndReason;
import forge.game.GameEntity;
import forge.game.GameObject;
import forge.game.GameRules;
import forge.game.GameType;
import forge.game.Match;
import forge.game.ability.ApiType;
import forge.game.ability.effects.CharmEffect;
import forge.game.card.Card;
import forge.game.combat.Combat;
import forge.game.combat.CombatUtil;
import forge.game.player.Player;
import forge.game.player.RegisteredPlayer;
import forge.game.spellability.AbilitySub;
import forge.game.spellability.SpellAbility;
import forge.game.spellability.SpellAbilityStackInstance;
import forge.game.zone.ZoneType;
import forge.gui.GuiBase;
import forge.item.PaperCard;
import forge.model.FModel;
import forge.util.MyRandom;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.Timer;
import java.util.TimerTask;

/**
 * Plays Forge games over stdin and stdout, one JSON object per line.
 *
 * <p>In: {"cmd":"reset","decks":[{name:count},{name:count}],"seed":n,"engine_seats":[..],
 * "clock":seconds} and {"cmd":"step","choice":[..]}. Out: {"decision":..}, {"outcome":..} or
 * {"error":..}. Seats listed in engine_seats are played by Forge's own AI and never asked.
 *
 * <p>Run it from Forge's folder: Forge finds its card scripts relative to the working directory.
 */
public final class ForgeBridge {
    private static final int TRIES = 10;
    private static PrintStream out;
    private static BufferedReader in;
    private static JsonObject waiting; // a reset that arrived in the middle of a game

    /** Leaves a game that was reset before it ended. An Error, so that no game code swallows it. */
    private static final class Abandoned extends Error {
        private static final long serialVersionUID = 1L;
    }

    public static void main(String[] args) throws Exception {
        out = new PrintStream(System.out, true, StandardCharsets.UTF_8);
        System.setOut(System.err); // Forge logs to stdout, which carries the protocol here
        in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        GuiBase.setInterface(new GuiDesktop());
        FModel.initialize(null, null);
        say("ready", new JsonObject());
        while (true) {
            JsonObject request = waiting != null ? waiting : read();
            waiting = null;
            try {
                if (request.get("cmd").getAsString().equals("reset")) {
                    run(request);
                } else {
                    fail("no game is waiting for a choice");
                }
            } catch (Abandoned e) {
                // the next reset is already in `waiting`
            } catch (Exception | StackOverflowError e) {
                e.printStackTrace();
                fail(e.toString());
            }
        }
    }

    private static void run(JsonObject request) {
        MyRandom.setRandom(new Random(request.get("seed").getAsLong()));
        List<Deck> decks = new ArrayList<>();
        JsonArray unknown = new JsonArray();
        JsonArray hardForAi = new JsonArray();
        for (JsonElement cards : request.getAsJsonArray("decks")) {
            Deck deck = new Deck("deck" + decks.size());
            for (Map.Entry<String, JsonElement> entry : cards.getAsJsonObject().entrySet()) {
                PaperCard card = FModel.getMagicDb().getCommonCards().getCard(entry.getKey());
                if (card == null) {
                    unknown.add(entry.getKey());
                    continue;
                }
                if (card.getRules().getAiHints().getRemAIDecks()) {
                    hardForAi.add(entry.getKey());
                }
                deck.getMain().add(card, entry.getValue().getAsInt());
            }
            decks.add(deck);
        }
        if (unknown.size() > 0) {
            JsonObject body = new JsonObject();
            body.add("unknown_cards", unknown);
            say("error", body);
            return;
        }

        List<Integer> engineSeats = new ArrayList<>();
        request.getAsJsonArray("engine_seats").forEach(s -> engineSeats.add(s.getAsInt()));
        List<RegisteredPlayer> players = new ArrayList<>();
        for (int seat = 0; seat < 2; seat++) {
            RegisteredPlayer player = new RegisteredPlayer(decks.get(seat));
            player.setPlayer(
                    engineSeats.contains(seat)
                            ? new LobbyPlayerAi("seat" + seat, null)
                            : new Outside(seat));
            players.add(player);
        }
        GameRules rules = new GameRules(GameType.Constructed);
        rules.setAppliedVariants(EnumSet.of(GameType.Constructed));
        Match match = new Match(rules, players, "decksage");
        Game game = match.createGame();
        game.setNoGUIUser();

        // Two AIs can stall for good, and then nothing else would end the game.
        int clock = request.get("clock").getAsInt();
        boolean[] stopped = {false};
        Timer timer = new Timer(true);
        if (engineSeats.size() == 2) {
            timer.schedule(
                    new TimerTask() {
                        @Override
                        public void run() {
                            stopped[0] = true;
                            game.setGameOver(GameEndReason.Draw);
                        }
                    },
                    clock * 1000L);
        }
        try {
            match.startGame(game);
        } finally {
            timer.cancel();
        }

        JsonObject body = new JsonObject();
        boolean draw = stopped[0] || game.getOutcome() == null || game.getOutcome().isDraw();
        body.addProperty(
                "winner",
                draw ? -1 : game.getOutcome().getWinningLobbyPlayer().getName().equals("seat0") ? 0 : 1);
        body.addProperty("turns", game.getPhaseHandler().getTurn());
        if (stopped[0]) {
            body.addProperty("reason", "stopped after " + clock + " seconds");
        }
        body.add("hard_for_ai", hardForAi);
        say("outcome", body);
    }

    private static JsonObject read() throws java.io.IOException {
        String line = in.readLine();
        if (line == null) {
            System.exit(0);
        }
        return JsonParser.parseString(line).getAsJsonObject();
    }

    private static void say(String key, JsonObject body) {
        JsonObject message = new JsonObject();
        message.add(key, body);
        out.println(message);
    }

    private static void fail(String reason) {
        JsonObject body = new JsonObject();
        body.addProperty("reason", reason);
        say("error", body);
    }

    private static final class Outside extends LobbyPlayerAi {
        private final int seat;

        Outside(int seat) {
            super("seat" + seat, null);
            this.seat = seat;
        }

        @Override
        public Player createIngamePlayer(Game game, int id) {
            Player player = new Player(getName(), game, id);
            player.setFirstController(new Asking(game, player, this, seat));
            return player;
        }
    }

    /** Asks outside for the main decisions. Every method not overridden here is Forge's AI. */
    private static final class Asking extends PlayerControllerAi {
        private final int seat;
        private boolean playing;

        Asking(Game game, Player player, LobbyPlayerAi lobby, int seat) {
            super(game, player, lobby);
            this.seat = seat;
        }

        @Override
        public boolean mulliganKeepHand(Player first, int cardsToReturn) {
            JsonArray options = new JsonArray();
            options.add(option("keep", "keep", null));
            options.add(option("mulligan", "mulligan", null));
            return ask("mulligan", options, 1, 1).get(0) == 0;
        }

        @Override
        public List<SpellAbility> chooseSpellAbilityToPlay() {
            List<SpellAbility> plays = plays();
            if (plays.isEmpty()) {
                return null;
            }
            JsonArray options = new JsonArray();
            for (SpellAbility sa : plays) {
                Card card = sa.getHostCard();
                String kind =
                        sa.isLandAbility() ? "land"
                                : !sa.isSpell() ? "ability"
                                : card.isCreature() ? "creature"
                                : "spell";
                JsonObject option = option(kind, card.getName(), card);
                option.addProperty("text", sa.getDescription());
                options.add(option);
            }
            options.add(option("pass", "pass", null));
            int pick = ask("play", options, 1, 1).get(0);
            return pick == plays.size() ? null : new ArrayList<>(List.of(plays.get(pick)));
        }

        private List<SpellAbility> plays() {
            Player me = player;
            Game game = me.getGame();
            List<SpellAbility> all =
                    ComputerUtilAbility.getOriginalAndAltCostAbilities(
                            ComputerUtilAbility.getSpellAbilities(
                                    ComputerUtilAbility.getAvailableCards(game, me), me),
                            me);
            List<SpellAbility> plays = new ArrayList<>();
            Set<String> seen = new java.util.HashSet<>();
            for (SpellAbility sa : all) {
                sa.setActivatingPlayer(me);
                if (sa.isManaAbility() || getAi().hasFailedToCast(sa)
                        || RunawayLoop.exceeded(sa) || !sa.canPlay()) {
                    continue;
                }
                if (!sa.isLandAbility()) {
                    if (!hasTargets(sa)
                            || !ComputerUtilCost.canPayCost(sa, me, false)) {
                        continue;
                    }
                    // Only Forge's AI knows how to pick X, so it also decides when X is worth it.
                    if (hasX(sa) && !getAi().canPlaySa(sa).willingToPlay()) {
                        continue;
                    }
                }
                Card card = sa.getHostCard();
                // Copies in hand are the same play. Permanents are not: they differ in what they carry.
                boolean inHand = card.isInZone(ZoneType.Hand);
                String same = inHand ? card.getName() : "#" + card.getId();
                if (seen.add(same + "|" + sa.getDescription() + "|" + sa.getPayCosts())) {
                    plays.add(sa);
                }
            }
            return plays;
        }

        /** Whether there are enough legal targets, looking inside the modes of a modal card. */
        private boolean hasTargets(SpellAbility sa) {
            for (SpellAbility part = sa; part != null; part = part.getSubAbility()) {
                part.setActivatingPlayer(player);
                if (part.usesTargeting() && targets(part).size() < part.getMinTargets()) {
                    return false;
                }
            }
            return sa.getApi() != ApiType.Charm
                    || CharmEffect.makePossibleOptions(sa).stream().anyMatch(this::hasTargets);
        }

        /** Everything this may target now: players, cards, and spells on the stack. */
        private List<GameObject> targets(SpellAbility sa) {
            List<GameObject> found = new ArrayList<>();
            for (GameEntity entity : sa.getTargetRestrictions().getAllCandidates(sa)) {
                // A spell is targeted as a spell, not as its card.
                if (!(entity instanceof Card card && card.isInZone(ZoneType.Stack))) {
                    found.add(entity);
                }
            }
            if (sa.getTargetRestrictions().getZone().contains(ZoneType.Stack)) {
                for (SpellAbilityStackInstance instance : player.getGame().getStack()) {
                    if (sa.canTargetSpellAbility(instance.getSpellAbility())) {
                        found.add(instance.getSpellAbility());
                    }
                }
            }
            found.removeAll(sa.getTargets());
            return found;
        }

        private static boolean hasX(SpellAbility sa) {
            return sa.getPayCosts() != null && sa.getPayCosts().hasXInAnyCostPart();
        }

        @Override
        public boolean playChosenSpellAbility(SpellAbility sa) {
            if (sa.isLandAbility() || hasX(sa)) {
                return super.playChosenSpellAbility(sa);
            }
            playing = true;
            try {
                // Remembers a play that failed, so that it is not offered again this turn.
                return playWithRollback(sa, SpellAbility::setupTargets);
            } finally {
                playing = false;
            }
        }

        @Override
        public boolean chooseTargetsFor(SpellAbility sa) {
            if (!playing) {
                return super.chooseTargetsFor(sa);
            }
            int most = sa.getMaxTargets();
            while (sa.getTargets().size() < most) {
                List<GameObject> legal = targets(sa);
                JsonArray options = new JsonArray();
                legal.forEach(target -> options.add(target(target)));
                boolean enough = sa.getTargets().size() >= sa.getMinTargets();
                if (legal.isEmpty()) {
                    return enough;
                }
                List<Integer> pick = ask("target", options, enough ? 0 : 1, 1);
                if (pick.isEmpty()) {
                    return true;
                }
                sa.getTargets().add(legal.get(pick.get(0)));
            }
            return true;
        }

        @Override
        public List<AbilitySub> chooseModeForAbility(
                SpellAbility sa, List<AbilitySub> possible, int min, int num, boolean repeat) {
            if (!playing || repeat) {
                return super.chooseModeForAbility(sa, possible, min, num, repeat);
            }
            List<AbilitySub> modes = new ArrayList<>(possible);
            modes.removeIf(mode -> !hasTargets(mode));
            if (modes.size() < min) {
                return super.chooseModeForAbility(sa, possible, min, num, repeat);
            }
            JsonArray options = new JsonArray();
            for (AbilitySub mode : modes) {
                options.add(option("mode", mode.getDescription(), null));
            }
            List<AbilitySub> chosen = new ArrayList<>();
            // Modes happen in the order printed, whatever order they were chosen in.
            ask("mode", options, min, Math.min(num, modes.size())).stream()
                    .sorted()
                    .forEach(i -> chosen.add(modes.get(i)));
            return chosen;
        }

        @Override
        public void declareAttackers(Player attacker, Combat combat) {
            for (int attempt = 0; attempt < TRIES; attempt++) {
                List<Card> able = new ArrayList<>();
                JsonArray options = new JsonArray();
                for (Card card : attacker.getCreaturesInPlay()) {
                    if (CombatUtil.canAttack(card)) {
                        able.add(card);
                        options.add(option("attacker", card.getName(), card));
                    }
                }
                if (able.isEmpty()) {
                    return;
                }
                for (int i : ask("attack", options, 0, able.size())) {
                    Card card = able.get(i);
                    List<GameEntity> places = new ArrayList<>();
                    JsonArray where = new JsonArray();
                    for (GameEntity defender : combat.getDefenders()) {
                        if (CombatUtil.canAttack(card, defender)) {
                            places.add(defender);
                            where.add(target(defender));
                        }
                    }
                    int pick = places.size() == 1 ? 0 : ask("attack where", where, 1, 1).get(0);
                    combat.addAttacker(card, places.get(pick));
                }
                if (CombatUtil.validateAttackers(combat)) {
                    return;
                }
                combat.clearAttackers();
            }
            super.declareAttackers(attacker, combat);
        }

        @Override
        public void declareBlockers(Player defender, Combat combat) {
            for (int attempt = 0; attempt < TRIES; attempt++) {
                List<Card> blocking = new ArrayList<>();
                for (Card card : defender.getCreaturesInPlay()) {
                    List<Card> attackers = new ArrayList<>();
                    JsonArray options = new JsonArray();
                    for (Card attacker : combat.getAttackers()) {
                        if (CombatUtil.canBlock(attacker, card, combat)) {
                            attackers.add(attacker);
                            options.add(option("block", attacker.getName(), attacker));
                        }
                    }
                    if (attackers.isEmpty()) {
                        continue;
                    }
                    options.add(option("no block", "no block", null));
                    JsonObject with = option("blocker", card.getName(), card);
                    int pick = ask("block", options, 1, 1, with).get(0);
                    if (pick < attackers.size()) {
                        combat.addBlocker(attackers.get(pick), card);
                        blocking.add(card);
                    }
                }
                if (CombatUtil.validateBlocks(combat, defender) == null) {
                    return;
                }
                blocking.forEach(combat::undoBlockingAssignment);
            }
            super.declareBlockers(defender, combat);
        }

        private List<Integer> ask(String kind, JsonArray options, int least, int most) {
            return ask(kind, options, least, most, null);
        }

        private List<Integer> ask(String kind, JsonArray options, int least, int most, JsonObject about) {
            JsonObject body = new JsonObject();
            body.addProperty("player", seat);
            body.addProperty("kind", kind);
            body.addProperty("least", least);
            body.addProperty("most", most);
            body.add("options", options);
            JsonObject view = view();
            if (about != null) {
                view.add("about", about);
            }
            body.add("view", view);
            say("decision", body);
            try {
                JsonObject answer = read();
                if (!answer.get("cmd").getAsString().equals("step")) {
                    waiting = answer;
                    throw new Abandoned();
                }
                List<Integer> choice = new ArrayList<>();
                answer.getAsJsonArray("choice").forEach(c -> choice.add(c.getAsInt()));
                return choice;
            } catch (java.io.IOException e) {
                throw new java.io.UncheckedIOException(e);
            }
        }

        /** What this player may see: the other hand is only a count. */
        private JsonObject view() {
            Game game = player.getGame();
            Player other = player.getOpponents().get(0);
            JsonObject view = new JsonObject();
            view.addProperty("turn", game.getPhaseHandler().getTurn());
            view.addProperty("my_turn", game.getPhaseHandler().getPlayerTurn() == player);
            view.addProperty("phase", String.valueOf(game.getPhaseHandler().getPhase()));
            view.addProperty("life", player.getLife());
            view.addProperty("their_life", other.getLife());
            view.add("hand", cards(player, ZoneType.Hand));
            view.addProperty("their_hand", other.getCardsIn(ZoneType.Hand).size());
            view.addProperty("library", player.getCardsIn(ZoneType.Library).size());
            view.addProperty("their_library", other.getCardsIn(ZoneType.Library).size());
            view.add("field", cards(player, ZoneType.Battlefield));
            view.add("their_field", cards(other, ZoneType.Battlefield));
            view.add("graveyard", cards(player, ZoneType.Graveyard));
            view.add("their_graveyard", cards(other, ZoneType.Graveyard));
            JsonArray stack = new JsonArray();
            for (SpellAbilityStackInstance item : game.getStack()) {
                stack.add(item.getStackDescription());
            }
            view.add("stack", stack);
            return view;
        }

        private JsonArray cards(Player owner, ZoneType zone) {
            JsonArray cards = new JsonArray();
            for (Card card : owner.getCardsIn(zone)) {
                JsonObject shown = new JsonObject();
                describe(shown, card);
                cards.add(shown);
            }
            return cards;
        }

        private JsonObject target(GameObject target) {
            if (target instanceof SpellAbility spell) {
                boolean mine = spell.getActivatingPlayer() == player;
                return option(mine ? "mine" : "theirs", spell.getHostCard().getName(), null);
            }
            if (target instanceof Card card) {
                boolean mine = card.getController() == player;
                return option(mine ? "mine" : "theirs", card.getName(), card);
            }
            return option(target == player ? "me" : "opponent", ((Player) target).getName(), null);
        }

        private JsonObject option(String kind, String label, Card card) {
            JsonObject option = new JsonObject();
            option.addProperty("kind", kind);
            option.addProperty("label", label);
            if (card != null) {
                describe(option, card);
                if (isHidden(card)) {
                    option.addProperty("label", "face-down card");
                }
            }
            return option;
        }

        private boolean isHidden(Card card) {
            return card.isFaceDown() && card.getController() != player;
        }

        private void describe(JsonObject into, Card card) {
            into.addProperty("id", card.getId());
            into.addProperty("card", isHidden(card) ? "face-down card" : card.getName());
            if (card.isInZone(ZoneType.Battlefield)) {
                into.addProperty("tapped", card.isTapped());
            }
            if (card.isCreature()) {
                into.addProperty("power", card.getNetPower());
                into.addProperty("toughness", card.getNetToughness());
            }
        }
    }
}
