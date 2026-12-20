`timescale 1ns/1ps
module tb;
    reg clk = 0;
    reg rst_n = 1;
    wire q0, q1, q2;
    wire [2:0] q = {q2, q1, q0};
    counter3_gate dut (.clk(clk), .rst_n(rst_n), .q0(q0), .q1(q1), .q2(q2));
    always #5 clk = ~clk;

    task expect_q(input [2:0] expected);
        if (q !== expected)
            $fatal(1, "At %0t ns: expected %b, got %b", $realtime, expected, q);
    endtask

    initial begin
        $dumpfile("counter3.vcd");
        $dumpvars(0, tb);
        // Asynchronous reset before the first rising clock edge.
        #1 rst_n = 0;
        #1 expect_q(3'b000);
        $display("COUNT %0d %03b", 0, q);
        #1 rst_n = 1;
        for (int n = 1; n <= 16; n++) begin
            @(posedge clk);
            #1 expect_q(n[2:0]);
            $display("COUNT %0d %03b", n, q);
            @(negedge clk);
            #1 expect_q(n[2:0]);
        end
        // Reset again mid-count, without a clock edge.
        @(posedge clk);
        #1 expect_q(3'b001);
        #1 rst_n = 0;
        #1 expect_q(3'b000);
        $display("ASYNC RESET PASS");
        $display("COUNTER3 PASS");
        $finish;
    end
endmodule
