import { StyleSheet, Text, View } from "react-native";
import { colors } from "../theme/colors";

export default function BrandLogo() {
  return (
    <View style={styles.logo} accessibilityLabel="Tarot Ori">
      <Text style={styles.tarot}>TAROT</Text>
      <View style={styles.oriRow}>
        <Text style={styles.ori}>ORI</Text>
        <View style={styles.symbol}>
          <View style={styles.symbolLine} />
          <View style={styles.symbolDotLarge} />
          <View style={styles.symbolDotMedium} />
          <View style={styles.symbolDotSmall} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  logo: {
    alignItems: "center",
    height: 156,
    justifyContent: "center",
    width: 235
  },
  tarot: {
    color: colors.brandPrimaryLight,
    fontSize: 30,
    fontWeight: "700",
    letterSpacing: 3,
    marginBottom: -4
  },
  oriRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10
  },
  ori: {
    color: colors.brandPrimaryLight,
    fontFamily: "serif",
    fontSize: 84,
    fontWeight: "700",
    lineHeight: 96
  },
  symbol: {
    alignItems: "center",
    height: 72,
    justifyContent: "flex-start",
    width: 18
  },
  symbolLine: {
    backgroundColor: "#000000",
    height: 44,
    width: 2
  },
  symbolDotLarge: {
    backgroundColor: "#000000",
    borderRadius: 6,
    height: 12,
    marginTop: 2,
    width: 12
  },
  symbolDotMedium: {
    backgroundColor: "#000000",
    borderRadius: 4,
    height: 8,
    marginTop: 3,
    width: 8
  },
  symbolDotSmall: {
    backgroundColor: "#000000",
    borderRadius: 2,
    height: 4,
    marginTop: 3,
    width: 4
  }
});
