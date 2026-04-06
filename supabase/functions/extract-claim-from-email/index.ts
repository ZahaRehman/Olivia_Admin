import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { emailText } = await req.json();
    
    if (!emailText) {
      return new Response(
        JSON.stringify({ error: "Email text is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) {
      throw new Error("LOVABLE_API_KEY is not configured");
    }

    console.log("Extracting claim details from email...");

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          {
            role: "system",
            content: `You are an AI assistant that extracts insurance claim information from emails. Extract the following details from the email and return them as a JSON object with these exact fields:
- title: A brief title describing the claim (e.g., "Lost ring at park", "Water damage to basement")
- claimant_name: Full name of the person making the claim
- claimant_email: Email address of the claimant
- claimant_phone: Phone number of the claimant (if available)
- insurer_name: Name of the insurance company
- policy_number: Policy number (if mentioned)
- notes: Any additional relevant details from the email

If a field is not found in the email, set it to null. Return ONLY the JSON object, no other text.`
          },
          {
            role: "user",
            content: emailText
          }
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "extract_claim_details",
              description: "Extract claim details from an insurance email",
              parameters: {
                type: "object",
                properties: {
                  title: { type: "string", description: "Brief title of the claim" },
                  claimant_name: { type: "string", description: "Full name of claimant" },
                  claimant_email: { type: "string", description: "Email of claimant" },
                  claimant_phone: { type: "string", description: "Phone number of claimant" },
                  insurer_name: { type: "string", description: "Name of insurance company" },
                  policy_number: { type: "string", description: "Policy number" },
                  notes: { type: "string", description: "Additional relevant details" }
                },
                required: [],
                additionalProperties: false
              }
            }
          }
        ],
        tool_choice: { type: "function", function: { name: "extract_claim_details" } }
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("AI Gateway error:", response.status, errorText);
      
      if (response.status === 429) {
        return new Response(
          JSON.stringify({ error: "Rate limit exceeded. Please try again later." }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      
      if (response.status === 402) {
        return new Response(
          JSON.stringify({ error: "Payment required. Please add credits to your workspace." }),
          { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      
      throw new Error(`AI Gateway error: ${response.status}`);
    }

    const data = await response.json();
    console.log("AI Response:", JSON.stringify(data, null, 2));

    // Extract the tool call result
    const toolCall = data.choices?.[0]?.message?.tool_calls?.[0];
    if (!toolCall) {
      throw new Error("No tool call in AI response");
    }

    const extractedData = JSON.parse(toolCall.function.arguments);
    console.log("Extracted claim details:", extractedData);

    return new Response(
      JSON.stringify({ success: true, data: extractedData }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );

  } catch (error: any) {
    console.error("Error in extract-claim-from-email:", error);
    return new Response(
      JSON.stringify({ error: error.message || "Failed to extract claim details" }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
