import { Image, StyleSheet, Text, View } from "react-native";
import OnboardingControls from "../components/OnboardingControls";
import TarotPattern from "../components/TarotPattern";
import { colors } from "../theme/colors";

const images = {
  oracle: require("../assets/onboarding-bg-oracle.png"),
  feature: require("../assets/onboarding-feature-card.png"),
  ori: require("../assets/onboarding-ori-card.png")
};

export default function OnboardingScreen({
  slide,
  onPrimaryPress,
  onSecondaryPress
}) {
  return (
    <View style={styles.screen}>
      <Illustration variant={slide.imageVariant} />
      <TarotPattern />
      <View style={[styles.copy, slide.eyebrow && styles.copyLower]}>
        <Text style={styles.title}>{slide.title}</Text>
        <Text style={styles.body}>{slide.body}</Text>
      </View>
      {slide.eyebrow ? <Text style={styles.eyebrow}>{slide.eyebrow}</Text> : null}
      <OnboardingControls
        activeDot={slide.activeDot}
        primaryLabel={slide.action}
        secondaryLabel={slide.secondaryAction}
        onPrimaryPress={onPrimaryPress}
        onSecondaryPress={onSecondaryPress}
      />
    </View>
  );
}

function Illustration({ variant }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Image
        source={images.oracle}
        style={styles.oracleImage}
        resizeMode="cover"
      />
      {variant === "feature" ? (
        <Image
          source={images.feature}
          style={styles.featureImage}
          resizeMode="contain"
        />
      ) : null}
      {variant === "ori" ? (
        <Image source={images.ori} style={styles.oriImage} resizeMode="contain" />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    backgroundColor: colors.backgroundPrimaryLight,
    flex: 1,
    overflow: "hidden"
  },
  copy: {
    alignItems: "center",
    gap: 20,
    left: "50%",
    marginLeft: -124,
    position: "absolute",
    top: 299,
    width: 248
  },
  copyLower: {
    top: 383
  },
  title: {
    color: colors.textSecondaryLight,
    fontFamily: "serif",
    fontSize: 32,
    fontWeight: "500",
    lineHeight: 42,
    textAlign: "center"
  },
  body: {
    color: colors.textSecondaryLight,
    fontFamily: "serif",
    fontSize: 20,
    fontWeight: "500",
    lineHeight: 28,
    textAlign: "center"
  },
  eyebrow: {
    color: colors.brandPrimaryLight,
    fontFamily: "serif",
    fontSize: 20,
    left: 134,
    lineHeight: 32,
    position: "absolute",
    textAlign: "center",
    top: 604,
    width: 223
  },
  oracleImage: {
    height: 928,
    left: -27,
    position: "absolute",
    top: -77,
    width: 429
  },
  featureImage: {
    height: 424,
    left: 39,
    position: "absolute",
    top: 33,
    width: 282
  },
  oriImage: {
    height: 391,
    left: 60,
    position: "absolute",
    top: -33,
    width: 261
  }
});
